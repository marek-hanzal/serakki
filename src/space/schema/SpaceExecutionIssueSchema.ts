import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

export const SpaceExecutionIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"SpaceExecution",
		]),
		space: IdSchema,
		spaceUid: IdSchema.optional(),
		definitionPath: z
			.array(
				z.union([
					z.string(),
					z.number(),
				]),
			)
			.optional(),
		message: z.string().optional(),
		reactionUid: IdSchema.optional(),
		reason: z.enum([
			"missing-state",
			"unexpected-state",
			"invalid-state",
			"invalid-origin",
			"invalid-phase",
			"invalid-lifetime",
			"invalid-reaction",
			"unsupported-rule",
			"unsupported-input",
			"unsupported-outcome",
		]),
	})
	.strict()
	.meta({
		id: "SpaceExecutionIssueSchema",
	});
export type SpaceExecutionIssueSchema = typeof SpaceExecutionIssueSchema;
export namespace SpaceExecutionIssueSchema {
	export type Type = z.infer<SpaceExecutionIssueSchema>;
}
