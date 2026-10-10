import { Clock, Context, type Effect } from "effect";

/** Session-only elapsed time; desktop hosts exclude system sleep and screen lock. */
export const TickClockFx = Context.Reference<Effect.Effect<number>>("TickClockFx", {
	defaultValue: () => Clock.currentTimeMillis,
});
