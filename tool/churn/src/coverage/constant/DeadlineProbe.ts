import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

const beforeTicks = 512;
const durationMs = beforeTicks * SimulationStepMs + 1;

/** Places both deadlines just beyond the timing wheel's 512-step ring. */
export const DeadlineProbe = {
	beforeTicks,
	durationMs,
	followupMs: durationMs + SimulationStepMs,
} as const;
