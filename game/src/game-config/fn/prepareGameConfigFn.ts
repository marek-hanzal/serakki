import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";

/** Detaches a canonical value once at admission; all readers share its prepared catalog. */
export const prepareGameConfigFn = (
	...input:
		| [
				config: GameConfigSchema.Type,
		  ]
		| [
				config: CompiledGameConfigSchema.Type,
				mode: "compiled",
		  ]
): GameConfig => {
	const { items, ...fields } =
		input.length === 1 ? compileGameConfigFn(input[0]) : structuredClone(input[0]);
	return {
		...fields,
		itemById: new Map(
			Object.entries(items).map(
				([key, item]) =>
					[
						Number(key),
						item,
					] as const,
			),
		),
	};
};
