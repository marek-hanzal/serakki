import { z } from "zod";
import { UnconditionalOutcomeSchema } from "./UnconditionalOutcomeSchema";
import { ConditionalOutcomeSchema } from "./ConditionalOutcomeSchema";

/** A direct operation or its distinct condition-gated variant, chosen when authored. */
export const OutcomeSchema = z
	.union([
		UnconditionalOutcomeSchema,
		ConditionalOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description:
			"One unconditional or condition-gated authored outcome. Only conditional outcomes carry enable and disable references.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}
