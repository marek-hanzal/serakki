import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const EngineBenchmarkInputSchema = z
	.object({
		name: z.string(),
		description: z.string(),
		current: z.number().int().nonnegative(),
		hubUids: z.array(IdSchema),
		collidingHubs: z.boolean(),
		config: GameConfigSchema,
	})
	.strict();
export type EngineBenchmarkInputSchema = typeof EngineBenchmarkInputSchema;
export namespace EngineBenchmarkInputSchema {
	export type Type = z.infer<EngineBenchmarkInputSchema>;
}
