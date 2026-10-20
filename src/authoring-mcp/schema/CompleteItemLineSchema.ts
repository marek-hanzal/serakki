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
		show: LineSchema.shape.show.removeDefault(),
		enable: LineSchema.shape.enable.removeDefault(),
	})
	.strict()
	.meta({
		...LineAuthoringSchema.meta(),
		id: "CompleteItemLineSchema",
		description:
			"A complete production line authoring value without its immutable UID. The trigger and weight default to manual and 1.",
	});

export type CompleteItemLineSchema = typeof CompleteItemLineSchema;
export namespace CompleteItemLineSchema {
	export type Type = z.output<CompleteItemLineSchema>;
}
