import { z } from "zod";

const preferences = z.strictObject({
	simpleMode: z.boolean(),
	cheats: z.boolean(),
});

/** One serialized scenario the runner hands to an isolated kernel process. */
export const ParityScenarioSchema = z.strictObject({
	name: z.string(),
	config: z.unknown(),
	compiled: z.boolean(),
	preferences,
	random: z.tuple([
		z.number(),
		z.number(),
		z.number(),
		z.number(),
	]),
	script: z.discriminatedUnion("kind", [
		z.strictObject({
			kind: z.literal("benchmark"),
			startProduction: z.boolean(),
			ticks: z.number().int().positive(),
			stateEvery: z.number().int().positive(),
		}),
		z.strictObject({
			kind: z.literal("player"),
			seed: z.number().int(),
			steps: z.number().int().positive(),
		}),
	]),
});
export type ParityScenarioSchema = typeof ParityScenarioSchema;
export namespace ParityScenarioSchema {
	export type Type = z.infer<ParityScenarioSchema>;
}
