import { z } from "zod";
import { LineAuthoringSchema } from "~/production-line/schema/LineAuthoringSchema";

/**
 * Complete authored line without the immutable UID assigned by the mutation.
 * Cross-field checks run on the resulting Item so focused and batch errors retain
 * operation, Item, and Line identity; the public schema still advertises them.
 */
export const CompleteItemLineSchema = z
	.object(LineAuthoringSchema.shape)
	.strict()
	.meta({
		...LineAuthoringSchema.meta(),
		id: "CompleteItemLineSchema",
		description:
			"A complete Line authoring value without its immutable UID. Enable and Disable require named Condition UIDs. Timing, interface and Default belong to Production uses. Selection weight belongs to each Interval, Lifetime or Units reference.",
	});

export type CompleteItemLineSchema = typeof CompleteItemLineSchema;
export namespace CompleteItemLineSchema {
	export type Type = z.output<CompleteItemLineSchema>;
}
