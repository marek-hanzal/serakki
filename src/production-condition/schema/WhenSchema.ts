import { z } from "zod";

import { CountSchema } from "./CountSchema";
import { ExistsSchema } from "./ExistsSchema";
import { RangeSchema } from "./RangeSchema";
import { InStackSchema } from "./InStackSchema";

/**
 * A standalone condition that produces a boolean result from game-state facts.
 *
 * Query variants own their quantity comparisons; ownership facts need no query.
 * The `type` discriminator keeps
 * the union explicit and directly compatible with `ts-pattern`.
 */
export const WhenSchema = z
	.discriminatedUnion("type", [
		ExistsSchema,
		CountSchema,
		RangeSchema,
		InStackSchema,
	])
	.meta({
		id: "WhenSchema",
		description:
			"A standalone condition that evaluates an Item query or exact-subject ownership fact.",
	});

export type WhenSchema = typeof WhenSchema;

export namespace WhenSchema {
	export type Type = z.infer<WhenSchema>;
}
