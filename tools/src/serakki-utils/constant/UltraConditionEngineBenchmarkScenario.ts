import { UltraEngineBenchmarkScenario } from "~tools/serakki-utils/constant/UltraEngineBenchmarkScenario";
import type { EngineBenchmarkScenario } from "~tools/serakki-utils/type/EngineBenchmarkScenario";

/** Keep the original Ultra comparison intact while exercising optional boolean work. */
export const UltraConditionEngineBenchmarkScenario = {
	...UltraEngineBenchmarkScenario,
	name: "ultra-64-conditions",
	description:
		"Ultra64 plus four independent 100 ms Condition gates per Item: full/short AND and OR, nested Rules, Range and Pattern; empty outcomes preserve ordinary behavior.",
	conditionStress: true,
} satisfies EngineBenchmarkScenario;
