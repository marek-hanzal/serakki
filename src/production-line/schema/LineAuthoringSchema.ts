import { z } from "zod";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { addLineConstraintIssuesFn } from "~/production-line/refinement/addLineConstraintIssuesFn";

/** Shared strict authoring value: canonical Line fields and constraints without a generated UID. */
export const LineAuthoringSchema = z
	.object(LineSchema.shape)
	.omit({
		uid: true,
	})
	.strict()
	.superRefine(addLineConstraintIssuesFn)
	.meta({
		...LineSchema.meta(),
		id: "LineAuthoringSchema",
		description: "A production line authoring value before its immutable UID is assigned.",
	});

export type LineAuthoringSchema = typeof LineAuthoringSchema;
export namespace LineAuthoringSchema {
	export type Type = z.infer<LineAuthoringSchema>;
}
