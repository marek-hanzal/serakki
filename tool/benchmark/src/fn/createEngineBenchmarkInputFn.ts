import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineBenchmarkConfigFn } from "~benchmark/fn/createEngineBenchmarkConfigFn";
import type { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

/** One scenario's authored benchmark input: its generated world and the full, busy hub Spaces that carry the measured cohort. */
export const createEngineBenchmarkInputFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
): EngineBenchmarkInputSchema.Type => {
	const generated = createEngineBenchmarkConfigFn(template, scenario);
	if (!generated.ok) throw new Error(generated.diagnostic);
	const config = GameConfigSchema.parse(generated.config);
	return {
		name: scenario.name,
		description: scenario.description,
		current: scenario.current,
		...(scenario.conditionStress
			? {
					conditionStress: true,
				}
			: {}),
		...(scenario.ultra
			? {
					ultra: true,
				}
			: {}),
		hubUids: config.spaces
			.filter(
				(_, index) => scenario.rooms[index].fill >= 0.75 && scenario.rooms[index].activity >= 0.5,
			)
			.map(({ uid }) => uid),
		config,
		...(scenario.gameplay === undefined
			? {}
			: {
					gameplay: scenario.gameplay,
				}),
	};
};
