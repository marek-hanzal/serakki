import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** Roots pulse on the blocked Tick, after opening all levels, Move, merge, Forge and Refine. */
export const holderIntervalMsFn = (inventoryDepth: number) =>
	(inventoryDepth + 5) * SimulationStepMs;
