import { Clock, Effect } from "effect";
import type { EnginePerformanceWindowSchema } from "~/game-performance/schema/EnginePerformanceWindowSchema";
import type { EnginePerformancePort } from "~/game-performance/type/EnginePerformancePort";

type Totals = EnginePerformanceWindowSchema.Type["timing"];

const emptyTotalsFn = (): Totals => ({
	advances: 0,
	simulationSteps: 0,
	totalMs: 0,
	maxMs: 0,
	over100Ms: 0,
});

/** One bounded window for a Worker session. Only a desktop poll projects or sends a record. */
export const createEnginePerformanceFx = Effect.fn("createEnginePerformanceFx")(function* (
	port: EnginePerformancePort,
	sessionId: string,
	engine: EnginePerformanceWindowSchema.Type["engine"],
) {
	const clock = yield* Clock.Clock;
	let startedAt = clock.monotonicTimeNanosUnsafe();
	let timing = emptyTotalsFn();
	let peak: EnginePerformanceWindowSchema.Type["peak"];
	let closed = false;
	const closeFn = () => {
		closed = true;
		peak = undefined;
		port.closeFn();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			port.subscribeFn((value) => {
				if (closed || value !== null) return;
				try {
					const now = clock.monotonicTimeNanosUnsafe();
					const snapshot: EnginePerformanceWindowSchema.Type | null =
						peak === undefined
							? null
							: {
									sessionId,
									windowMs: Number(now - startedAt) / 1_000_000,
									engine,
									timing,
									peak,
								};
					startedAt = now;
					timing = emptyTotalsFn();
					peak = undefined;
					port.postMessageFn(snapshot);
				} catch {
					closeFn();
				}
			}),
		),
		(unsubscribeFn) =>
			Effect.sync(() => {
				unsubscribeFn();
				closeFn();
			}),
	);
	return {
		recordFn: (sample: NonNullable<EnginePerformanceWindowSchema.Type["peak"]>) => {
			if (
				closed ||
				!Number.isFinite(sample.durationMs) ||
				sample.durationMs < 0 ||
				sample.simulationSteps <= 0
			)
				return;
			if (peak === undefined || sample.durationMs > timing.maxMs) peak = sample;
			timing.advances++;
			timing.simulationSteps += sample.simulationSteps;
			timing.totalMs += sample.durationMs;
			timing.maxMs = Math.max(timing.maxMs, sample.durationMs);
			timing.over100Ms += Number(sample.durationMs > 100);
		},
	};
});
