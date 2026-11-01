import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

/** Both subject kinds persist the same phase/countdown receipt, never a fresh timer on hydration. */
export const readScheduleStateIssueFn = ({
	interval,
	lifetime,
	state,
}: {
	readonly interval?: IntervalSchema.Type;
	readonly lifetime?: LifetimeSchema.Type;
	readonly state?: ScheduleStateSchema.Type;
}): "unexpected-state" | "missing-state" | "invalid-phase" | "invalid-lifetime" | undefined => {
	if (interval === undefined && lifetime === undefined)
		return state === undefined ? undefined : "unexpected-state";
	if (state === undefined) return "missing-state";
	if (
		interval === undefined
			? state.remainingIntervalMs !== undefined
			: state.remainingIntervalMs === undefined ||
				!Number.isSafeInteger(state.remainingIntervalMs) ||
				state.remainingIntervalMs <= 0 ||
				state.remainingIntervalMs > interval.intervalMs
	)
		return "invalid-phase";
	if (
		lifetime === undefined
			? state.remainingDurationMs !== undefined
			: state.remainingDurationMs === undefined ||
				!Number.isSafeInteger(state.remainingDurationMs) ||
				state.remainingDurationMs < 0 ||
				state.remainingDurationMs > lifetime.durationMs
	)
		return "invalid-lifetime";
	return undefined;
};
