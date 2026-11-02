import { Cause, Effect, Fiber, Layer, Ref, Schedule, Semaphore, Sink, Stream } from "effect";

import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";

interface Props<Error = unknown> {
	intervalMs?: number;
	isEnabledFn?: () => boolean;
	onFatalErrorFn?: (cause: Cause.Cause<Error>) => void;
	saveFx: (
		state: StateSchema.Type,
		metadata: RuntimeSaveFx.Metadata,
	) => Effect.Effect<void, Error, never>;
}

/**
 * Owns autosave for one GameSession.
 *
 * Coalesced commits, explicit flush and scope finalization share one mutex, so
 * durable writes cannot overtake each other. Gameplay owns the runtime; this
 * layer only converts the latest committed snapshot into persisted state.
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
			const lastSaved = yield* Ref.make<RuntimeSchema.Type | undefined>(undefined);
			const discarded = yield* Ref.make(false);
			const saveMutex = yield* Semaphore.make(1);

			const flush = saveMutex.withPermits(1)(
				Effect.uninterruptible(
					Effect.suspend(() => {
						// Skipped admission must never acknowledge an unwritten snapshot.
						if (!isEnabledFn()) return Effect.void;
						return Effect.all([
							committedTransitions.read,
							Ref.get(lastSaved),
						]).pipe(
							Effect.flatMap(([{ runtime, sequence }, saved]) =>
								runtime === saved
									? Effect.void
									: saveFx(
											fromRuntimeFn({
												runtime,
											}),
											{
												sequence,
											},
										).pipe(Effect.andThen(Ref.set(lastSaved, runtime))),
							),
						);
					}),
				),
			);

			const saveSnapshotFx = (
				writeFx: (
					state: StateSchema.Type,
					metadata: RuntimeSaveFx.Metadata,
				) => Effect.Effect<void, unknown>,
			) =>
				saveMutex.withPermits(1)(
					Effect.uninterruptible(
						Effect.gen(function* () {
							if (!isEnabledFn() || (yield* Ref.get(discarded))) return;
							const { runtime, sequence } = yield* committedTransitions.read;
							yield* writeFx(
								fromRuntimeFn({
									runtime,
								}),
								{
									sequence,
								},
							);
						}),
					),
				);

			const stream = committedTransitions.changes.pipe(
				Stream.map((transition) => transition.runtime),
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
