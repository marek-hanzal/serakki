import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

/** Synchronized material Jobs and renewal concentrate work in the same tick. */
export const UltraEngineBenchmarkScenario = {
	name: "ultra-64",
	version: 1,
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
