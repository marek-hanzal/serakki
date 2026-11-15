import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** Consume every due pulse before attempts; each interval retains only its remaining phase. */
export const advanceScheduleFn = ({
	interval,
	state,
}: {
	readonly interval?: readonly IntervalSchema.Type[];
	readonly state: ScheduleStateSchema.Type;
}) => {
	if (!interval?.length) return undefined;
	const schedule = {
		...state,
	};
	const due: {
		readonly uid: number;
	}[] = [];
	for (const timer of interval) {
		const receipt = state[timer.uid];
		const phase = receipt.remainingMs - SimulationStepMs;
		const pulse = phase <= 0;
		schedule[timer.uid] = {
			remainingMs: pulse ? phase + timer.intervalMs : phase,
		};
		if (pulse)
			due.push({
				uid: timer.uid,
			});
	}
	return {
		schedule,
		due,
	};
};
