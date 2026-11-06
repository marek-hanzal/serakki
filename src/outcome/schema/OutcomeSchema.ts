import { LockOutcomeSchema } from "./LockOutcomeSchema";
import { z } from "zod";
import { DirectOutcomeSchema } from "./DirectOutcomeSchema";

export const OutcomeSchema = z
	.union([
		...DirectOutcomeSchema.options,
		LockOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description:
			"One authored item, counter, order, move, lock, remove, replace, space, space-reset, time, atmosphere or playlist outcome.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}
