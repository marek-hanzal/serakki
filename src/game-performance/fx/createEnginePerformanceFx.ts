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
	readonly spaces: Transition["runtime"]["spaceUidByInstance"];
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
		spaces: before.spaceUidByInstance,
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
		initializedSpacesBefore: Object.keys(spaces).length,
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
	let pairedTs = emptyTotalsFn();
	let rust = emptyTotalsFn();
	let tsPeak: Peak | undefined;
	let rustPeak: Peak | undefined;
	let closed = false;
	// Shadow and primary can settle on either side of a poll or scheduler yield.
	let unpaired = new WeakMap<
		Transition,
		{
			engine: "ts" | "rust";
			durationMs: number;
		}
	>();
	const addFn = (totals: Totals, durationMs: number, steps: number) => {
		totals.advances++;
		totals.simulationSteps += steps;
		totals.totalMs += durationMs;
		totals.maxMs = Math.max(totals.maxMs, durationMs);
		totals.over100Ms += Number(durationMs > 100);
	};
	const recordFn = (engine: "ts" | "rust", transition: Transition, durationMs: number) => {
		if (closed || !Number.isFinite(durationMs) || durationMs < 0) return;
		const steps = simulationStepsFn(transition);
		if (steps <= 0) return;
		if (engine === "ts") {
			if (tsPeak === undefined || durationMs > ts.maxMs)
				tsPeak = capturePeakFn(transition, steps);
			addFn(ts, durationMs, steps);
		}
		const other = unpaired.get(transition);
		if (other === undefined) {
			unpaired.set(transition, {
				engine,
				durationMs,
			});
			return;
		}
		if (other.engine === engine) return;
		unpaired.delete(transition);
		const tsMs = engine === "ts" ? durationMs : other.durationMs;
		const rustMs = engine === "rust" ? durationMs : other.durationMs;
		if (rustPeak === undefined || rustMs > rust.maxMs)
			rustPeak = capturePeakFn(transition, steps);
		addFn(pairedTs, tsMs, steps);
		addFn(rust, rustMs, steps);
	};
	const closeFn = () => {
		closed = true;
		tsPeak = rustPeak = undefined;
		unpaired = new WeakMap();
		port.close();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			port.onmessage = (event: MessageEvent<unknown>) => {
				if (closed || event.data !== null) return;
				try {
					const now = clock.monotonicTimeNanosUnsafe();
					const snapshot: EnginePerformanceWindowSchema.Type | null =
						tsPeak === undefined && rustPeak === undefined
							? null
							: {
									sessionId,
									windowMs: Number(now - startedAt) / 1_000_000,
									ts,
									tsPeak:
										tsPeak === undefined
											? undefined
											: describePeakFn(tsPeak, ts.maxMs),
									paired:
										rustPeak === undefined
											? undefined
											: {
													ts: pairedTs,
													rust,
													rustPeak: describePeakFn(rustPeak, rust.maxMs),
												},
								};
					startedAt = now;
					ts = emptyTotalsFn();
					pairedTs = emptyTotalsFn();
					rust = emptyTotalsFn();
					tsPeak = rustPeak = undefined;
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
		recordTsFn: (transition: Transition, durationMs: number) =>
			recordFn("ts", transition, durationMs),
		recordRustFn: (transition: Transition, durationMs: number) =>
			recordFn("rust", transition, durationMs),
	};
});
