import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TerminationCauseSchema } from "~/item-terminal/schema/TerminationCauseSchema";

/** A queued or active job disagrees with its authored terminal line. */
export const JobTerminalCauseInvalidIssueSchema = z
	.object({
		jobId: IdSchema,
		ownerItemId: IdSchema,
		executionUid: IdSchema,
		expectedCause: TerminationCauseSchema.optional(),
		actualCause: TerminationCauseSchema.optional(),
		type: RuntimeCheckIssueEnumSchema.extract([
			"JobTerminalCauseInvalid",
		]),
	})
	.strict()
	.meta({
		id: "JobTerminalCauseInvalidIssueSchema",
		description: "A queued or active job has a terminal cause inconsistent with its line.",
	});
export type JobTerminalCauseInvalidIssueSchema = typeof JobTerminalCauseInvalidIssueSchema;
export namespace JobTerminalCauseInvalidIssueSchema {
	export type Type = z.infer<JobTerminalCauseInvalidIssueSchema>;
}
