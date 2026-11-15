import { Cause, Effect, Fiber, Layer, Ref, Schedule, Semaphore, Sink, Stream } from "effect";

import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";

interface Props<Error = unknown> {
	intervalMs?: number;
	isEnabledFn?: () => boolean;
	onFatalErrorFn?: (cause: Cause.Cause<Error>) => void;
	saveFx: (
		checkpoint: CheckpointSchema.Type,
		metadata: RuntimeSaveFx.Metadata,
	) => Effect.Effect<void, Error, never>;
}

/**
 * Owns autosave for one GameSession.
 *
 * Coalesced commits, explicit flush and scope finalization share one mutex, so
 * durable writes cannot overtake each other. The Runtime store captures world,
 * RNG and issuance history; this layer prepares that checkpoint for durable storage.
 */
export const RuntimeSaveLayerFx = <Error>({
	intervalMs = 300_000,
	isEnabledFn = () => true,
	onFatalErrorFn = () => undefined,
	saveFx,
}: Props<Error>) =>
	Layer.effect(
		RuntimeSaveFx,
		Effect.gen(function* () {
			const committedTransitions = yield* CommittedTransitionsFx;
			const store = yield* RuntimeStoreFx;
			const lastSaved = yield* Ref.make<
				Pick<CheckpointSchema.Type, "sequence" | "identityCursor"> | undefined
			>(undefined);
			const discarded = yield* Ref.make(false);
			const saveMutex = yield* Semaphore.make(1);

			const flush = saveMutex.withPermits(1)(
				Effect.uninterruptible(
					Effect.suspend(() => {
						// Skipped admission must never acknowledge an unwritten snapshot.
						if (!isEnabledFn()) return Effect.void;
						return Effect.all([
							store.readCheckpoint,
							Ref.get(lastSaved),
						]).pipe(
							Effect.flatMap(([checkpoint, saved]) =>
								checkpoint.sequence === saved?.sequence &&
								checkpoint.identityCursor === saved.identityCursor
									? Effect.void
									: saveFx(readSavableCheckpointFn(checkpoint), {
											sequence: checkpoint.sequence,
										}).pipe(
											Effect.andThen(
												Ref.set(lastSaved, {
													sequence: checkpoint.sequence,
													identityCursor: checkpoint.identityCursor,
												}),
											),
										),
							),
						);
					}),
				),
			);

			const saveSnapshotFx = (
				writeFx: (
					checkpoint: CheckpointSchema.Type,
					metadata: RuntimeSaveFx.Metadata,
				) => Effect.Effect<void, unknown>,
			) =>
				saveMutex.withPermits(1)(
					Effect.uninterruptible(
						Effect.gen(function* () {
							if (!isEnabledFn() || (yield* Ref.get(discarded))) return;
							const checkpoint = yield* store.readCheckpoint;
							yield* writeFx(readSavableCheckpointFn(checkpoint), {
								sequence: checkpoint.sequence,
							});
						}),
					),
				);

			const stream = committedTransitions.changes.pipe(
				Stream.map((transition) => transition.sequence),
				Stream.changesWith(Object.is),
				Stream.map((): void => undefined),
				// Tick can change Runtime forever. A bounded window coalesces save signals
				// without requiring gameplay to become quiet; flush reads the latest snapshot.
				intervalMs > 0
					? Stream.aggregateWithin(Sink.drain, Schedule.spaced(`${intervalMs} millis`))
					: (value) => value,
				Stream.runForEach(() =>
					flush.pipe(
						Effect.onError((cause) =>
							Cause.hasInterruptsOnly(cause)
								? Effect.void
								: Effect.sync(() => onFatalErrorFn(cause)),
						),
					),
				),
			);
			const consumer = yield* Effect.forkScoped(stream, {
				startImmediately: true,
			});
			// Reset first stops the consumer, then joins any in-flight write before disposal.
			const discard = Ref.set(discarded, true).pipe(
				Effect.andThen(Fiber.interrupt(consumer)),
				Effect.andThen(saveMutex.withPermits(1)(Effect.void)),
			);

			// Normal scope closure stops future autosave work before the final flush.
			yield* Effect.addFinalizer(() =>
				Fiber.interrupt(consumer).pipe(
					Effect.andThen(Ref.get(discarded)),
					Effect.flatMap((shouldDiscard) =>
						shouldDiscard
							? Effect.void
							: flush.pipe(
									Effect.catchCause((cause) =>
										Cause.hasInterruptsOnly(cause)
											? Effect.void
											: Effect.sync(() => onFatalErrorFn(cause)),
									),
								),
					),
				),
			);

			return {
				saveSnapshotFx,
				discard,
				flush,
			};
		}),
	);
