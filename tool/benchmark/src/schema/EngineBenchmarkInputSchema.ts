import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { NestedInventoryBenchmarkScenario } from "~benchmark/constant/NestedInventoryBenchmarkScenario";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

const gameplay = z.strictObject({
	fill: z.number().min(0).max(1),
	activity: z.number().min(0).max(1),
	moversPerBoard: z.number().int().positive(),
	fastOwnersPerBoard: z.number().int().positive(),
	productionOwners: z.number().int().positive(),
}) satisfies z.ZodType<NonNullable<EngineBenchmarkScenario["gameplay"]>>;

const tickInput = z.strictObject({
	kind: z.literal("tick"),
	config: GameConfigSchema,
	ultra: z.literal(true).optional(),
	gameplay: gameplay.optional(),
});

export const EngineBenchmarkInputSchema = z.discriminatedUnion("kind", [
	tickInput,
	z.strictObject({
		kind: z.literal(NestedInventoryBenchmarkScenario.name),
		config: GameConfigSchema,
	}),
]);

export namespace EngineBenchmarkInputSchema {
	export type Tick = z.infer<typeof tickInput>;
}
