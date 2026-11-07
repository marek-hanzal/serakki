import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** Consume every due pulse before attempts; each interval retains its own phase and seed ordinal. */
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
		readonly uid: string;
		readonly pulseSequence: number;
	}[] = [];
	for (const timer of interval) {
		const receipt = state[timer.uid];
		const phase = receipt.remainingMs - SimulationStepMs;
		const pulse = phase <= 0;
		schedule[timer.uid] = {
			remainingMs: pulse ? phase + timer.intervalMs : phase,
			pulseSequence: receipt.pulseSequence + Number(pulse),
		};
		if (pulse)
			due.push({
				uid: timer.uid,
				pulseSequence: receipt.pulseSequence,
			});
	}
	return {
		schedule,
		due,
	};
};
