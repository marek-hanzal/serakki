import { Clock, Effect, Exit, Layer, SynchronizedRef } from "effect";

import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { TickFx } from "~/game-tick/service/TickFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";

interface TickCursor {
	readonly observedAtMs: number;
	readonly lastStepAtMs: number;
}

const makeTickFx = Effect.fn("makeTickFx")(function* (speedUpMultiplier: number) {
	const tickClockFx = yield* TickClockFx;
	const observedAtMs = yield* tickClockFx;
	const runtimeFx = yield* RuntimeFx;
	const cursor = yield* SynchronizedRef.make<TickCursor>({
		observedAtMs,
		lastStepAtMs: observedAtMs,
	});
	const performanceListeners = new Set<(sample: TickPerformance) => void>();
	const monotonicMillisFx = Clock.monotonicTimeNanos.pipe(
		Effect.map((nanos) => Number(nanos) / 1_000_000),
	);
	let windowStartedAtMs = yield* monotonicMillisFx;
	let wakes = 0,
		advances = 0,
		failedAdvances = 0,
		simulationBudgetMs = 0;
	let advanceMs = 0,
		maxAdvanceMs = 0,
		maxWakeGapMs = 0,
		droppedWallMs = 0;
	let reactionEvaluations = 0,
		reactionAttempts = 0,
		reactionWaves = 0,
		reactionRejections = 0;

	const advanceRuntime = Effect.uninterruptible(
		SynchronizedRef.modifyEffect(cursor, (state: TickCursor) =>
			Effect.gen(function* () {
				const startedAtMs = yield* monotonicMillisFx;
				const nowMs = yield* tickClockFx;
				const runtime = yield* runtimeFx.read;
				const accelerated =
					runtime.cheats.enabled &&
					runtime.cheats.speedUpGameplay &&
					speedUpMultiplier > 1;
				const wallStepMs = SimulationStepMs / (accelerated ? speedUpMultiplier : 1);
				const observedElapsedMs = Math.max(0, nowMs - state.observedAtMs);
				const elapsedSinceStepMs = Math.max(0, nowMs - state.lastStepAtMs);
				const hasWork = elapsedSinceStepMs >= wallStepMs;
				const next: TickCursor = {
					observedAtMs: Math.max(state.observedAtMs, nowMs),
					lastStepAtMs: hasWork ? nowMs : state.lastStepAtMs,
				};
				// A due wake starts a fresh cadence, even after failure. Missed time and its
				// fractional remainder never carry into another automatic simulation step.
				const elapsedMs = hasWork ? SimulationStepMs : 0;
				const exit = yield* Effect.exit(
					Effect.gen(function* () {
						if (hasWork) {
							const work = yield* advanceRuntimeElapsedFx({
								elapsedMs,
							});
							reactionEvaluations += work.evaluations;
							reactionAttempts += work.attempts;
							reactionWaves += work.waves;
							reactionRejections += work.rejections;
						}
					}),
				);
				const finishedAtMs = yield* monotonicMillisFx;
				const costMs = Math.max(0, finishedAtMs - startedAtMs);
				wakes++;
				advances += Number(hasWork);
				failedAdvances += Number(Exit.isFailure(exit));
				simulationBudgetMs += elapsedMs;
				advanceMs += costMs;
				maxAdvanceMs = Math.max(maxAdvanceMs, costMs);
				maxWakeGapMs = Math.max(maxWakeGapMs, observedElapsedMs);
				droppedWallMs += hasWork ? elapsedSinceStepMs - wallStepMs : 0;
				if (finishedAtMs - windowStartedAtMs >= 1000) {
					const sample: TickPerformance = {
						windowMs: finishedAtMs - windowStartedAtMs,
						wakes,
						advances,
						failedAdvances,
						simulationBudgetMs,
						advanceMs,
						maxAdvanceMs,
						maxWakeGapMs,
						droppedWallMs,
						speedMultiplier: accelerated ? speedUpMultiplier : 1,
						items: runtime.items.length,
						jobs: runtime.jobs.length,
						queuedJobs: runtime.jobQueue.length,
						reactionEvaluations,
						reactionAttempts,
						reactionWaves,
						reactionRejections,
					};
					windowStartedAtMs = finishedAtMs;
					wakes = advances = failedAdvances = simulationBudgetMs = 0;
					advanceMs = maxAdvanceMs = maxWakeGapMs = droppedWallMs = 0;
					reactionEvaluations = reactionAttempts = reactionWaves = reactionRejections = 0;
					for (const listenerFn of performanceListeners) {
						// Observability must never reject or roll back a gameplay step.
						try {
							listenerFn(sample);
						} catch {
							/* Isolate a failed diagnostic sink. */
						}
					}
				}
				// Compensate computation time; even overloaded playback yields to the host.
				const nextDelayMs = Math.max(
					1,
					wallStepMs - (next.observedAtMs - next.lastStepAtMs) - costMs,
				);
				return [
					Exit.map(exit, () => nextDelayMs),
					next,
				] as const;
			}),
		).pipe(
			Effect.flatMap((exit) =>
				Exit.isSuccess(exit) ? Effect.succeed(exit.value) : Effect.failCause(exit.cause),
			),
		),
	);
	return {
		advanceRuntime,
		rebaseWallClock: SynchronizedRef.updateEffect(cursor, () =>
			tickClockFx.pipe(
				Effect.map((observedAtMs) => ({
					observedAtMs,
					lastStepAtMs: observedAtMs,
				})),
			),
		),
		subscribePerformanceFn: (listenerFn: (sample: TickPerformance) => void) => {
			performanceListeners.add(listenerFn);
			return () => {
				performanceListeners.delete(listenerFn);
			};
		},
	};
});

/** Builds Tick over an already-owned canonical Runtime. */
export const TickLayerFx = ({
	speedUpMultiplier = 1,
}: {
	readonly speedUpMultiplier?: number;
} = {}) => Layer.effect(TickFx, makeTickFx(speedUpMultiplier));
