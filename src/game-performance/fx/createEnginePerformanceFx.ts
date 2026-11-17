import { Clock, Effect } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { EnginePerformanceWindowSchema } from "~/game-performance/schema/EnginePerformanceWindowSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { EnginePerformancePort } from "~/game-performance/type/EnginePerformancePort";

type Transition = CommittedTransitionSchema.Type;
type Totals = EnginePerformanceWindowSchema.Type["timing"];

interface Peak {
	readonly sequence: number;
	readonly simulationSteps: number;
	readonly itemsBefore: number;
	readonly jobsBefore: number;
	readonly spaces: Transition["runtime"]["spaces"];
	readonly events: Transition["events"];
}

const peakEventLimit = 2048;

const emptyTotalsFn = (): Totals => ({
	advances: 0,
	simulationSteps: 0,
	totalMs: 0,
	maxMs: 0,
	over100Ms: 0,
});

const simulationStepsFn = (transition: Transition) =>
	(transition.simulationElapsedMs ?? 0) / SimulationStepMs;

const capturePeakFn = (transition: Transition, simulationSteps: number): Peak => {
	const before = transition.previousRuntime ?? transition.runtime;
	return {
		sequence: transition.sequence,
		simulationSteps,
		itemsBefore: before.items.length,
		jobsBefore: before.jobs.length,
		spaces: before.spaces,
		events: transition.events,
	};
};

const describePeakFn = ({ spaces, events, ...peak }: Peak, durationMs: number) => {
	const eventsCounted = Math.min(events.length, peakEventLimit);
	const counts: Partial<Record<GameEventSchema.Type["type"], number>> = {};
	for (let index = 0; index < eventsCounted; index++) {
		const type = events[index].type;
		counts[type] = (counts[type] ?? 0) + 1;
	}
	return {
		...peak,
		durationMs,
		initializedSpacesBefore: spaces.length,
		committedEvents: events.length,
		eventsCounted,
		itemMoves: counts["item:moved"] ?? 0,
		itemSwaps: counts["item:swapped"] ?? 0,
		jobsStarted: counts["job:started"] ?? 0,
		jobsCompleted: counts["job:completed"] ?? 0,
		jobsAborted: counts["job:aborted"] ?? 0,
	};
};

/** One bounded window for a Worker session. Only a desktop poll projects or sends a record. */
export const createEnginePerformanceFx = Effect.fn("createEnginePerformanceFx")(function* (
	port: EnginePerformancePort,
	sessionId: string,
	engine: EnginePerformanceWindowSchema.Type["engine"] = "typescript",
) {
	const clock = yield* Clock.Clock;
	let startedAt = clock.monotonicTimeNanosUnsafe();
	let timing = emptyTotalsFn();
	let tsPeak: Peak | undefined;
	let nativePeak: EnginePerformanceWindowSchema.Type["peak"];
	let closed = false;
	const addFn = (totals: Totals, durationMs: number, steps: number) => {
		totals.advances++;
		totals.simulationSteps += steps;
		totals.totalMs += durationMs;
		totals.maxMs = Math.max(totals.maxMs, durationMs);
		totals.over100Ms += Number(durationMs > 100);
	};
	const recordTsFn = (transition: Transition, durationMs: number) => {
		if (closed || !Number.isFinite(durationMs) || durationMs < 0) return;
		const steps = simulationStepsFn(transition);
		if (steps <= 0) return;
		if (tsPeak === undefined || durationMs > timing.maxMs)
			tsPeak = capturePeakFn(transition, steps);
		addFn(timing, durationMs, steps);
	};
	const closeFn = () => {
		closed = true;
		tsPeak = undefined;
		nativePeak = undefined;
		port.closeFn();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			return port.subscribeFn((value) => {
				if (closed || value !== null) return;
				try {
					const now = clock.monotonicTimeNanosUnsafe();
					const peak =
						tsPeak === undefined ? nativePeak : describePeakFn(tsPeak, timing.maxMs);
					const snapshot: EnginePerformanceWindowSchema.Type | null =
						peak === undefined
							? null
							: {
									sessionId,
									windowMs: Number(now - startedAt) / 1_000_000,
									engine,
									timing: timing,
									peak,
								};
					startedAt = now;
					timing = emptyTotalsFn();
					tsPeak = undefined;
					nativePeak = undefined;
					port.postMessageFn(snapshot);
				} catch {
					closeFn();
				}
			});
		}),
		(unsubscribeFn) =>
			Effect.sync(() => {
				unsubscribeFn();
				closeFn();
			}),
	);
	return {
		recordTsFn,
		recordNativeFn: (sample: NonNullable<EnginePerformanceWindowSchema.Type["peak"]>) => {
			if (
				closed ||
				!Number.isFinite(sample.durationMs) ||
				sample.durationMs < 0 ||
				sample.simulationSteps <= 0
			)
				return;
			if (nativePeak === undefined || sample.durationMs > timing.maxMs) nativePeak = sample;
			addFn(timing, sample.durationMs, sample.simulationSteps);
		},
	};
});
