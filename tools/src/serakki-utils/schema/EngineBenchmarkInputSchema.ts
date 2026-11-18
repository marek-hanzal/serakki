import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineBenchmarkScenario } from "~tools/serakki-utils/type/EngineBenchmarkScenario";

const gameplay = z.strictObject({
	fill: z.number().min(0).max(1),
	activity: z.number().min(0).max(1),
	moversPerBoard: z.number().int().positive(),
	fastOwnersPerBoard: z.number().int().positive(),
	productionOwners: z.number().int().positive(),
}) satisfies z.ZodType<NonNullable<EngineBenchmarkScenario["gameplay"]>>;

export const EngineBenchmarkInputSchema = z
	.object({
		name: z.string(),
		description: z.string(),
		current: z.number().int().nonnegative(),
		ultra: z.literal(true).optional(),
		conditionStress: z.literal(true).optional(),
		hubUids: z.array(IdSchema),
		config: GameConfigSchema,
		gameplay: gameplay.optional(),
	})
	.strict();
export type EngineBenchmarkInputSchema = typeof EngineBenchmarkInputSchema;
export namespace EngineBenchmarkInputSchema {
	export type Type = z.infer<EngineBenchmarkInputSchema>;
}
