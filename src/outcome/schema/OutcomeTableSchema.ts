import { z } from "zod";
import { OutcomeRollSchema } from "./OutcomeRollSchema";
import { OutcomeRollSetSchema } from "./OutcomeRollSetSchema";

/**
 * A named result produced by a gameplay source such as a production line or stash.
 */
export const OutcomeTableSchema = z
	.discriminatedUnion("type", [
		OutcomeRollSchema,
		OutcomeRollSetSchema,
	])
	.meta({
		id: "OutcomeTableSchema",
		description: "Ordered rolls, optionally grouped into weighted alternative sets.",
	});

export type OutcomeTableSchema = typeof OutcomeTableSchema;

export namespace OutcomeTableSchema {
	export type Type = z.infer<OutcomeTableSchema>;
}
