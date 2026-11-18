import type { EngineBenchmarkScenario } from "~tools/serakki-utils/type/EngineBenchmarkScenario";

/** Deliberately synchronized stress; ordinary benchmark cases remain regression controls. */
export const UltraEngineBenchmarkScenario = {
	name: "ultra-64",
	description:
		"64 dense Boards; every Item runs Counters, queries, movement, interactions and renewal; A/B also run material/free Jobs.",
	current: 0,
	ultra: true,
	rooms: Array.from(
		{
			length: 64,
		},
		() => ({
			width: 17,
			height: 17,
			fill: 0.85,
			activity: 1,
		}),
	),
} satisfies EngineBenchmarkScenario;
