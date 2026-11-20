import { z } from "zod";

const preferences = z.strictObject({
	simpleMode: z.boolean(),
	cheats: z.boolean(),
});

/** One serialized scenario the runner hands to an isolated kernel process. */
export const ParityScenarioSchema = z.strictObject({
	name: z.string(),
	config: z.strictObject({
		kind: z.enum([
			"authored",
			"compiled",
			"core",
		]),
		value: z.unknown(),
	}),
	preferences,
	initial: z.discriminatedUnion("kind", [
		z.strictObject({
			kind: z.literal("new"),
			random: z.tuple([
				z.number(),
				z.number(),
				z.number(),
				z.number(),
			]),
		}),
		z.strictObject({
			kind: z.literal("restore"),
			checkpoint: z.unknown(),
		}),
	]),
	// Raises every identity of the candidate's restored checkpoint: same gameplay,
	// different internal numbering, which parity must not distinguish.
	candidateShift: z.number().int().positive().optional(),
	// `false` leaves views and the outcomes of view intents out; scripts still decide as with views.
	views: z.boolean().optional(),
	script: z.discriminatedUnion("kind", [
		// Compares how each engine admits the world and, once both admit it, the
		// state and session after one save and restore round trip and after a start.
		z.strictObject({
			kind: z.literal("create"),
		}),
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
