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
 * The periodic clock pulse remains authoritative while Tick skips stable runtime work.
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
			let resumeSignal = yield* Deferred.make<void>();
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
				pause: gate.withPermits(1)(
					Effect.gen(function* () {
						if (paused) return;
						resumeSignal = yield* Deferred.make<void>();
						paused = true;
						yield* tick.rebaseWallClock;
					}),
				),
				resume: gate.withPermits(1)(
					Effect.gen(function* () {
						if (!paused) return;
						yield* tick.rebaseWallClock;
						paused = false;
						yield* Deferred.succeed(resumeSignal, undefined);
					}),
				),
			};
		}),
	);
};
