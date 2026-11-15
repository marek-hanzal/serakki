import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
export const JobOwnerMissingIssueSchema = z
	.object({
		jobId: RuntimeIdSchema,
		ownerItemId: RuntimeIdSchema,
		type: RuntimeCheckIssueEnumSchema.extract([
			"JobOwnerMissing",
		]),
	})
	.strict()
	.meta({
		id: "JobOwnerMissingIssueSchema",
		description: "An active job references a missing owner item.",
	});
export type JobOwnerMissingIssueSchema = typeof JobOwnerMissingIssueSchema;
export namespace JobOwnerMissingIssueSchema {
	export type Type = z.infer<JobOwnerMissingIssueSchema>;
}
