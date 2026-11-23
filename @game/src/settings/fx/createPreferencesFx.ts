import { Cause, Effect, Exit, Fiber, Option, Predicate, Semaphore } from "effect";
import type { z } from "zod";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";
import { PreferenceError } from "~/settings/error/PreferenceError";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";
export namespace createPreferencesFx {
	export interface Props<Snapshot> extends persistSnapshotFx.Target {
		/** The application's strict snapshot; every field has a default. */
		readonly schema: z.ZodType<Snapshot>;
		readonly readFx: Effect.Effect<Uint8Array | null, unknown>;
	}
	export interface Output<Snapshot> {
		readonly readFx: Effect.Effect<Snapshot, PreferenceError>;
		/** Admits one untrusted patch; the snapshot schema decides the merged result. */
		readonly updateFx: (
			patch: Readonly<Record<string, unknown>>,
		) => Effect.Effect<void, PreferenceError>;
	}
}

const maxPreferenceBytes = 16 * 1_024;

/** Absent patch fields keep their stored value; object fields such as sound and graphics merge per entry. */
const applyPatchFn = (
	snapshot: Readonly<Record<string, unknown>>,
	patch: Readonly<Record<string, unknown>>,
) =>
	Object.fromEntries([
		...Object.entries(snapshot),
		...Object.entries(patch)
			.filter(([, value]) => value !== undefined)
			.map(
				([key, value]): [
					string,
					unknown,
				] => {
					const stored = Object.hasOwn(snapshot, key) ? snapshot[key] : undefined;
					return [
						key,
						Predicate.isReadonlyObject(stored) && Predicate.isReadonlyObject(value)
							? {
									...stored,
									...value,
								}
							: value,
					];
				},
			),
	]);

/** Only one typed rejection becomes PreferenceError; all other reasons retain their full Cause. */
const failPreferenceFx = (operation: string, cause: Cause.Cause<unknown>) =>
	recoverExactCauseFailureFx(cause, (failure) =>
		Effect.fail(
			new PreferenceError({
				operation,
				cause: failure,
			}),
		),
	);

/**
 * One host owns accepted memory for one application's schema; a change is acknowledged once
 * accepted there. One scoped writer persists only the latest pending snapshot each second, retries
 * isolated failures in the background and makes one final best-effort write at retirement.
 * Malformed content falls back to defaults without a repair write. Graphics settings change only
 * presentation, never authored data, engine facts or saves.
 */
export const createPreferencesFx = Effect.fn("createPreferencesFx")(function* <
	Snapshot extends Readonly<Record<string, unknown>>,
>({ schema, readFx, writeFx }: createPreferencesFx.Props<Snapshot>) {
	const gate = yield* Semaphore.make(1);
	const defaults = schema.parse({});
	let current: Snapshot | undefined;
	let pending: Snapshot | undefined;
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
						schema.parse(JSON.parse(new TextDecoder().decode(bytes))),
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
	const updateFx = (patch: Readonly<Record<string, unknown>>) =>
		gate
			.withPermits(1)(
				Effect.uninterruptible(
					Effect.gen(function* () {
						yield* assertOpenFx;
						const previous = yield* loadFx;
						const next = yield* Effect.try(() => {
							const snapshot = schema.parse(applyPatchFn(previous, patch));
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
	} satisfies createPreferencesFx.Output<Snapshot>;
});
