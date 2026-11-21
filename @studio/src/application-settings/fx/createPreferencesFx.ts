import { Cause, Effect, Exit, Fiber, Option, Semaphore } from "effect";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { CursorSize } from "~/application-settings/constant/CursorSize";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { failPreferenceFx } from "~/application-settings/fx/failPreferenceFx";
import type { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";
import type { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";
import { type SoundPreferences } from "~studio/application-settings/service/SoundPreferences";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";
import { PreferencesSchema } from "~studio/application-settings/schema/PreferencesSchema";
export namespace createPreferencesFx {
	export interface Props extends persistSnapshotFx.Target {
		readonly readFx: Effect.Effect<Uint8Array | null, unknown>;
	}
	export interface Output {
		readonly graphicsPreferences: GraphicsPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly cursorSizePreferences: CursorSizePreferences;
	}
}

const maxPreferenceBytes = 16 * 1_024;

/**
 * One host owns accepted memory; a change is acknowledged once accepted there. One scoped writer
 * persists only the latest pending snapshot each second, retries isolated failures in the
 * background and makes one final best-effort write at retirement. Malformed content falls back to
 * defaults without a repair write.
 */
export const createPreferencesFx = Effect.fn("createPreferencesFx")(function* ({
	readFx,
	writeFx,
}: createPreferencesFx.Props) {
	const gate = yield* Semaphore.make(1);
	const defaults = PreferencesSchema.parse({
		sound: defaultSoundSettings,
		cursorSize: CursorSize.default,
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
	const readValueFx = <Value>(selectFn: (snapshot: PreferencesSchema.Type) => Value) =>
		gate
			.withPermits(1)(assertOpenFx.pipe(Effect.andThen(loadFx), Effect.map(selectFn)))
			.pipe(Effect.catchCause((cause) => failPreferenceFx("read preferences", cause)));
	const updateFx = (patchFn: (snapshot: PreferencesSchema.Type) => PreferencesSchema.Type) =>
		gate
			.withPermits(1)(
				Effect.uninterruptible(
					Effect.gen(function* () {
						yield* assertOpenFx;
						const previous = yield* loadFx;
						const next = yield* Effect.try(() => {
							const snapshot = PreferencesSchema.parse(patchFn(previous));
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
		graphicsPreferences: {
			readFx: readValueFx((snapshot) => ({
				...snapshot.graphics,
			})),
			writeFx: (setting, enabled) =>
				updateFx((snapshot) => ({
					...snapshot,
					graphics: {
						...snapshot.graphics,
						[setting]: enabled,
					},
				})),
		},
		cursorSizePreferences: {
			readFx: readValueFx((snapshot) => snapshot.cursorSize),
			writeFx: (cursorSize) =>
				updateFx((snapshot) => ({
					...snapshot,
					cursorSize,
				})),
		},
		soundPreferences: {
			readFx: readValueFx((snapshot) => ({
				...snapshot.sound,
			})),
			writeVolumeFx: (channel, volume) =>
				updateFx((snapshot) => ({
					...snapshot,
					sound: {
						...snapshot.sound,
						[channel]: volume,
					},
				})),
		},
	} satisfies createPreferencesFx.Output;
});
