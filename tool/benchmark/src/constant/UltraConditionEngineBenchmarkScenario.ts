import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

/** Adds Condition gates to the synchronized Ultra workload. */
export const UltraConditionEngineBenchmarkScenario = {
	...UltraEngineBenchmarkScenario,
	name: "ultra-64-conditions",
	version: 2,
	conditionStress: true,
} satisfies EngineBenchmarkScenario;
