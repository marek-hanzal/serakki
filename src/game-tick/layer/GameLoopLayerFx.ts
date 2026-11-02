import { Cause, Deferred, Effect, Fiber, Layer, Semaphore } from "effect";

import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { TickFx } from "~/game-tick/service/TickFx";

interface GameLoopLayerProps {
	readonly intervalMs?: number;
	readonly startPaused?: boolean;
	readonly onFatalErrorFn?: (cause: unknown) => void;
}

/**
 * Starts one scoped production Tick fiber for the lifetime of a game session.
 *
 * The periodic clock pulse remains authoritative between gameplay commands.
 * An async runtime notification has no commit timestamp, so rebasing wall time when its
 * listener runs would silently move job completion boundaries under renderer load.
 */
export const GameLoopLayerFx = ({
	intervalMs,
	startPaused = false,
	onFatalErrorFn = () => undefined,
}: GameLoopLayerProps = {}) => {
	return Layer.effect(
		GameLoopFx,
		Effect.gen(function* () {
			const gate = yield* Semaphore.make(1);
			const tick = yield* TickFx;
			let paused = startPaused;
			let playbackRevision = 0;
			let resumeSignal = yield* Deferred.make<void>();
			// Route departure and return can overlap while Tick or clock rebasing holds the gate.
			// A superseded request must never override the player's latest playback intent.
			const setPausedFx = (nextPaused: boolean) =>
				Effect.suspend(() => {
					const revision = ++playbackRevision;
					return gate.withPermits(1)(
						Effect.gen(function* () {
							if (revision !== playbackRevision) return;
							if (nextPaused) {
								if (paused) return;
								resumeSignal = yield* Deferred.make<void>();
								paused = true;
								yield* tick.rebaseWallClock;
								return;
							}
							// Returning to gameplay drops time even if its departure pause never got the gate.
							yield* tick.rebaseWallClock;
							if (revision !== playbackRevision) return;
							paused = false;
							yield* Deferred.succeed(resumeSignal, undefined);
						}),
					);
				});
			const advance = gate.withPermits(1)(
				Effect.gen(function* () {
					if (paused)
						return {
							type: "paused" as const,
							signal: resumeSignal,
						};
					return {
						type: "advance" as const,
						nextDelayMs: yield* tick.advanceRuntime,
					};
				}).pipe(
					Effect.onError((cause) =>
						Cause.hasInterruptsOnly(cause)
							? Effect.void
							: Effect.sync(() => onFatalErrorFn(cause)),
					),
				),
			);
			// A positive timer yields the worker event loop to incoming commands;
			// a fiber-only yield cannot provide that host scheduling boundary.
			const fiber = yield* advance.pipe(
				Effect.flatMap((step) =>
					step.type === "paused"
						? Deferred.await(step.signal)
						: Effect.sleep(Math.max(1, intervalMs ?? step.nextDelayMs)),
				),
				Effect.forever,
				Effect.forkScoped({
					startImmediately: true,
				}),
			);
			return {
				stop: Fiber.interrupt(fiber).pipe(Effect.asVoid),
				pause: setPausedFx(true),
				resume: setPausedFx(false),
			};
		}),
	);
};
