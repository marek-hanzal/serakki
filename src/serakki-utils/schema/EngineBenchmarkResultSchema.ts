import { z } from "zod";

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
		deliveries: z.number(),
		expiries: z.number(),
		hits: z.number(),
		spaceHits: z.number(),
		evaluations: z.number(),
		attempts: z.number(),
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
		finalStateHash: z.string(),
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
					queued: z.number(),
					work,
				})
				.strict(),
		),
		...distribution.shape,
	})
	.strict();
export type EngineBenchmarkResultSchema = typeof EngineBenchmarkResultSchema;
export namespace EngineBenchmarkResultSchema {
	export type Type = z.infer<EngineBenchmarkResultSchema>;
}
