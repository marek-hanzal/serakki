import { Clock, Context, Effect } from "effect";

/** Local monotonic pacing only; elapsed real time never becomes simulation debt. */
export const TickClockFx = Context.Reference<Effect.Effect<number>>("TickClockFx", {
	defaultValue: () =>
		Clock.monotonicTimeNanos.pipe(Effect.map((nanos) => Number(nanos) / 1_000_000)),
});
