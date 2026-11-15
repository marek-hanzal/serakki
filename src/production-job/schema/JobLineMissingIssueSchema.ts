import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const JobLineMissingIssueSchema = z
	.object({
		jobId: RuntimeIdSchema,
		ownerItemId: RuntimeIdSchema,
		productionUid: IdSchema,
		type: RuntimeCheckIssueEnumSchema.extract([
			"JobLineMissing",
		]),
	})
	.strict()
	.meta({
		id: "JobLineMissingIssueSchema",
		description: "An active job references a missing owner line.",
	});
export type JobLineMissingIssueSchema = typeof JobLineMissingIssueSchema;
export namespace JobLineMissingIssueSchema {
	export type Type = z.infer<JobLineMissingIssueSchema>;
}
