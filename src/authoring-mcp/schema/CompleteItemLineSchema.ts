import { z } from "zod";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { LineAuthoringSchema } from "~/production-line/schema/LineAuthoringSchema";

/**
 * Complete authored line without the immutable UID assigned by the mutation.
 * Cross-field checks run on the resulting Item so focused and batch errors retain
 * operation, Item, and Line identity; the public schema still advertises them.
 */
export const CompleteItemLineSchema = z
	.object(LineAuthoringSchema.shape)
	.extend({
		default: LineSchema.shape.default.removeDefault(),
	})
	.strict()
	.meta({
		...LineAuthoringSchema.meta(),
		id: "CompleteItemLineSchema",
		description:
			"A complete production line authoring value without its immutable UID. Enable, Disable, Show and Hide each require a named Condition UID. Optional influences assigns unique Influence UIDs that conditionally change the base duration when a job starts. The trigger and weight default to manual and 1.",
	});

export type CompleteItemLineSchema = typeof CompleteItemLineSchema;
export namespace CompleteItemLineSchema {
	export type Type = z.output<CompleteItemLineSchema>;
}
