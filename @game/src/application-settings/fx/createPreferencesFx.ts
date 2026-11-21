import { CursorSize } from "~/application-settings/constant/CursorSize";
import { Cause, Effect, Exit, Fiber, Option, Semaphore } from "effect";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import type { PreferencesPatchSchema } from "~/application-settings/schema/PreferencesPatchSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { failPreferenceFx } from "~/application-settings/fx/failPreferenceFx";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";
export namespace createPreferencesFx {
	export interface Props extends persistSnapshotFx.Target {
		readonly readFx: Effect.Effect<Uint8Array | null, unknown>;
	}
	export interface Output {
		readonly readFx: Effect.Effect<PreferencesSchema.Type, PreferenceError>;
		readonly updateFx: (
			patch: PreferencesPatchSchema.Type,
		) => Effect.Effect<void, PreferenceError>;
	}
}

const maxPreferenceBytes = 16 * 1_024;

/** Absent patch fields keep their stored value; sound channels and graphics settings merge per entry. */
const applyPatchFn = (
	snapshot: PreferencesSchema.Type,
	patch: PreferencesPatchSchema.Type,
): PreferencesSchema.Type => ({
	sound: {
		...snapshot.sound,
		...patch.sound,
	},
	cheats: patch.cheats ?? snapshot.cheats,
	lastPackageId: patch.lastPackageId === undefined ? snapshot.lastPackageId : patch.lastPackageId,
	language: patch.language ?? snapshot.language,
	cursorSize: patch.cursorSize ?? snapshot.cursorSize,
	tutorialSeen: patch.tutorialSeen ?? snapshot.tutorialSeen,
	simpleMode: patch.simpleMode ?? snapshot.simpleMode,
	graphics: {
		...snapshot.graphics,
		...patch.graphics,
	},
});

/**
 * One host owns accepted memory; a change is acknowledged once accepted there. One scoped writer
 * persists only the latest pending snapshot each second, retries isolated failures in the
 * background and makes one final best-effort write at retirement. Malformed content falls back to
 * defaults without a repair write. Graphics settings change only presentation, never authored data,
 * engine facts or saves.
 */
export const createPreferencesFx = Effect.fn("createPreferencesFx")(function* ({
	readFx,
	writeFx,
}: createPreferencesFx.Props) {
	const gate = yield* Semaphore.make(1);
	const defaults = PreferencesSchema.parse({
		sound: defaultSoundSettings,
		cheats: false,
		lastPackageId: null,
		language: "en",
		cursorSize: CursorSize.default,
		tutorialSeen: false,
	});
	let current: PreferencesSchema.Type | undefined;
	let pending: PreferencesSchema.Type | undefined;
	let closed = false;
	const assertOpenFx = Effect.suspend(() =>
		closed ? Effect.fail(new Error("The preferences owner is closed.")) : Effect.void,
	);
	const flushFx = Effect.gen(function* () {
		const snapshot = pending;
		if (snapshot === undefined) return true;
		return yield* persistSnapshotFx(snapshot, {
			writeFx,
		}).pipe(
			Effect.andThen(
				Effect.sync(() => {
					// An older acknowledgement cannot erase a change accepted during its write.
					if (pending === snapshot) pending = undefined;
					return true;
				}),
			),
			Effect.catchCause((cause) =>
				Option.isSome(readExactCauseFailureFn(cause))
					? Effect.logWarning(
							"Preferences persistence failed; retrying in the background.",
							cause,
						).pipe(Effect.as(false))
					: // Keep storage interruption distinct from the writer's ordinary stop, even during close.
						Effect.die(cause),
			),
			Effect.uninterruptible,
		);
	});
	const writer = yield* Effect.forkScoped(
		Effect.forever(
			Effect.gen(function* () {
				yield* Effect.sleep("1 second");
				if (!(yield* flushFx)) yield* Effect.sleep("4 seconds");
			}),
		),
	);
	yield* Effect.addFinalizer(() =>
		Effect.gen(function* () {
			closed = true;
			yield* gate.withPermits(1)(Effect.void);
			yield* Fiber.interrupt(writer);
			const settled = yield* Fiber.await(writer);
			// Shutdown gets one final attempt, without a retry loop or recovery copy.
			yield* (
				Exit.isFailure(settled) && !Cause.hasInterruptsOnly(settled.cause)
					? Effect.failCause(settled.cause)
					: Effect.void
			).pipe(Effect.ensuring(flushFx));
		}),
	);
	const loadFx = Effect.gen(function* () {
		if (current !== undefined) return current;
		const bytes = yield* readFx;
		if (bytes !== null && bytes.byteLength > maxPreferenceBytes)
			return yield* Effect.fail(new Error("Stored preferences exceed their byte limit."));
		// Invalid content uses defaults; transport failures never seed memory.
		current =
			bytes === null
				? defaults
				: yield* Effect.try(() =>
						PreferencesSchema.parse(JSON.parse(new TextDecoder().decode(bytes))),
					).pipe(Effect.catch(() => Effect.succeed(defaults)));
		return current;
	});
	// Readers receive a copy; accepted memory changes only through updateFx.
	const readSnapshotFx = gate
		.withPermits(1)(
			assertOpenFx.pipe(
				Effect.andThen(loadFx),
				Effect.map((snapshot) => structuredClone(snapshot)),
			),
		)
		.pipe(Effect.catchCause((cause) => failPreferenceFx("read preferences", cause)));
	const updateFx = (patch: PreferencesPatchSchema.Type) =>
		gate
			.withPermits(1)(
				Effect.uninterruptible(
					Effect.gen(function* () {
						yield* assertOpenFx;
						const previous = yield* loadFx;
						const next = yield* Effect.try(() => {
							const snapshot = PreferencesSchema.parse(applyPatchFn(previous, patch));
							const bytes = new TextEncoder().encode(
								`${JSON.stringify(snapshot, undefined, "\t")}\n`,
							);
							if (bytes.byteLength > maxPreferenceBytes)
								throw new Error("Preferences exceed their byte limit.");
							return snapshot;
						});
						if (JSON.stringify(previous) === JSON.stringify(next)) return;
						current = next;
						pending = next;
					}),
				),
			)
			.pipe(Effect.catchCause((cause) => failPreferenceFx("write preferences", cause)));
	return {
		readFx: readSnapshotFx,
		updateFx,
	} satisfies createPreferencesFx.Output;
});
