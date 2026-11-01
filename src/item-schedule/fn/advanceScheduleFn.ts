import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** A fixed-step receipt consumes due stimuli before their caller attempts any Line. */
export const advanceScheduleFn = ({
	lifetime,
	interval,
	state,
}: {
	readonly lifetime?: LifetimeSchema.Type;
	readonly interval?: IntervalSchema.Type;
	readonly state: ScheduleStateSchema.Type;
}) => {
	const remainingDurationMs =
		state.remainingDurationMs === undefined || lifetime === undefined
			? state.remainingDurationMs
			: Math.max(0, state.remainingDurationMs - SimulationStepMs);
	const phase =
		state.remainingIntervalMs === undefined || interval === undefined
			? state.remainingIntervalMs
			: state.remainingIntervalMs - SimulationStepMs;
	if (remainingDurationMs === state.remainingDurationMs && phase === state.remainingIntervalMs)
		return undefined;
	const pulse = interval !== undefined && phase !== undefined && phase <= 0;
	return {
		pulse,
		lifetimeDue:
			lifetime !== undefined &&
			state.remainingDurationMs !== undefined &&
			state.remainingDurationMs > 0 &&
			remainingDurationMs === 0,
		schedule: {
			...state,
			remainingDurationMs,
			remainingIntervalMs: pulse ? phase + interval.intervalMs : phase,
			pulseSequence: pulse ? (state.pulseSequence ?? 0) + 1 : state.pulseSequence,
		},
	};
};
