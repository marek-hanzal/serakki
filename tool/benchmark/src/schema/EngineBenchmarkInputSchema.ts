import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

const gameplay = z.strictObject({
	fill: z.number().min(0).max(1),
	activity: z.number().min(0).max(1),
	moversPerBoard: z.number().int().positive(),
	fastOwnersPerBoard: z.number().int().positive(),
	productionOwners: z.number().int().positive(),
}) satisfies z.ZodType<NonNullable<EngineBenchmarkScenario["gameplay"]>>;

export const EngineBenchmarkInputSchema = z.strictObject({
	config: GameConfigSchema,
	ultra: z.literal(true).optional(),
	gameplay: gameplay.optional(),
});
export type EngineBenchmarkInputSchema = typeof EngineBenchmarkInputSchema;
export namespace EngineBenchmarkInputSchema {
	export type Type = z.infer<EngineBenchmarkInputSchema>;
}
