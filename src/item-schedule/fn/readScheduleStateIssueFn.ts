import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

/** Saved receipts address exact authored UIDs; hydration never restarts a clock. */
export const readScheduleStateIssueFn = ({
	interval,
	state,
}: {
	readonly interval?: readonly IntervalSchema.Type[];
	readonly state?: ScheduleStateSchema.Type;
}): "unexpected-state" | "missing-state" | "invalid-phase" | undefined => {
	if (!interval?.length) return state === undefined ? undefined : "unexpected-state";
	if (state === undefined) return "missing-state";
	if (Object.keys(state).length !== interval.length) return "invalid-phase";
	for (const timer of interval) {
		const receipt = state[timer.uid];
		if (
			// biome-ignore lint/plugin/review-long-condition: These checks jointly validate one saved receipt against its authored period and random ordinal.
			receipt === undefined ||
			!Number.isSafeInteger(receipt.remainingMs) ||
			receipt.remainingMs <= 0 ||
			receipt.remainingMs > timer.intervalMs ||
			!Number.isSafeInteger(receipt.pulseSequence) ||
			receipt.pulseSequence < 0
		)
			return "invalid-phase";
	}
	return undefined;
};
