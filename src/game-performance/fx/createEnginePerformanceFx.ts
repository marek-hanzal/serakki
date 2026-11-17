import { Clock, Effect } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { EnginePerformanceWindowSchema } from "~/game-performance/schema/EnginePerformanceWindowSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

type Transition = CommittedTransitionSchema.Type;
type Totals = EnginePerformanceWindowSchema.Type["ts"];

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
	port: MessagePort,
	sessionId: string,
) {
	const clock = yield* Clock.Clock;
	let startedAt = clock.monotonicTimeNanosUnsafe();
	let ts = emptyTotalsFn();
	let tsPeak: Peak | undefined;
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
		if (tsPeak === undefined || durationMs > ts.maxMs)
			tsPeak = capturePeakFn(transition, steps);
		addFn(ts, durationMs, steps);
	};
	const closeFn = () => {
		closed = true;
		tsPeak = undefined;
		port.close();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			port.onmessage = (event: MessageEvent<unknown>) => {
				if (closed || event.data !== null) return;
				try {
					const now = clock.monotonicTimeNanosUnsafe();
					const snapshot: EnginePerformanceWindowSchema.Type | null =
						tsPeak === undefined
							? null
							: {
									sessionId,
									windowMs: Number(now - startedAt) / 1_000_000,
									ts,
									tsPeak: describePeakFn(tsPeak, ts.maxMs),
								};
					startedAt = now;
					ts = emptyTotalsFn();
					tsPeak = undefined;
					port.postMessage(snapshot);
				} catch {
					closeFn();
				}
			};
			port.addEventListener("close", closeFn, {
				once: true,
			});
		}),
		() => Effect.sync(closeFn),
	);
	return {
		recordTsFn,
	};
});
