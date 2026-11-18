import { z } from "zod";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { EngineBenchmarkInputSchema } from "~tools/serakki-utils/schema/EngineBenchmarkInputSchema";

const population = {
	items: z.number().int().nonnegative(),
	activeOwners: z.number().int().nonnegative(),
	movers: z.number().int().nonnegative(),
	fastOwners: z.number().int().nonnegative(),
	productionOwners: z.number().int().nonnegative(),
	courierOwners: z.number().int().nonnegative(),
};
const gameplay = z.strictObject({
	requested: EngineBenchmarkInputSchema.shape.gameplay.unwrap(),
	actual: z.strictObject({
		fill: z.number().nonnegative(),
		activity: z.number().nonnegative(),
		movers: population.movers,
		fastOwners: population.fastOwners,
		productionOwners: population.productionOwners,
		courierOwners: population.courierOwners,
		factoryBoards: z.number().int().nonnegative(),
		jobs: z.number().int().nonnegative(),
		intervalOwnersByMs: z.record(z.string(), z.number().int().nonnegative()),
		productionOwnersByMs: z.record(z.string(), z.number().int().nonnegative()),
		jobsByMs: z.record(z.string(), z.number().int().nonnegative()),
		boards: z.array(
			z.strictObject({
				instanceId: RuntimeIdSchema,
				spaceUid: IdSchema,
				width: z.number().int().positive(),
				height: z.number().int().positive(),
				usableCells: z.number().int().nonnegative(),
				...population,
				fill: z.number().nonnegative(),
				activity: z.number().nonnegative(),
			}),
		),
	}),
});

const distribution = z
	.object({
		mean: z.number(),
		p50: z.number(),
		p95: z.number(),
		p99: z.number(),
		max: z.number(),
		overBudget: z.number(),
	})
	.strict();
const work = z
	.object({
		moves: z.number(),
		interactions: z.number(),
		jobs: z.number(),
		hits: z.number(),
	})
	.strict();
export const EngineBenchmarkResultSchema = z
	.object({
		name: z.string(),
		description: z.string(),
		node: z.string(),
		policyMs: z.number(),
		stepMs: z.number(),
		startupMs: z.number(),
		warmupSteps: z.number(),
		measuredSteps: z.number(),
		spaces: z.number(),
		items: z.number(),
		activeOwners: z.number(),
		currentItems: z.number(),
		currentGeometry: z.string(),
		backgroundHubs: z.number(),
		hubSlots: z.array(z.number()),
		worldHash: z.string(),
		finalCheckpointHash: z.string(),
		geometry: z.record(z.string(), z.number()),
		work,
		blocks: z.array(
			z
				.object({
					...distribution.shape,
					samples: z.array(z.number()),
					batchSizes: z.array(z.number()),
					hubBatches: z.array(z.number()),
					items: z.number(),
					jobs: z.number(),
					work,
				})
				.strict(),
		),
		...distribution.shape,
		gameplay: gameplay.optional(),
	})
	.strict();
export type EngineBenchmarkResultSchema = typeof EngineBenchmarkResultSchema;
export namespace EngineBenchmarkResultSchema {
	export type Type = z.infer<EngineBenchmarkResultSchema>;
}
