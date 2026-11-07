import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { ReservedLocationSchema } from "~/item-location/schema/ReservedLocationSchema";

export const JobMaterialOrphanIssueSchema = z
	.object({
		itemId: IdSchema,
		jobId: IdSchema,
		location: ReservedLocationSchema,
		type: RuntimeCheckIssueEnumSchema.extract([
			"JobMaterialOrphan",
		]),
	})
	.strict()
	.meta({
		id: "JobMaterialOrphanIssueSchema",
		description: "One reserved material item references a missing active job.",
	});

export type JobMaterialOrphanIssueSchema = typeof JobMaterialOrphanIssueSchema;

export namespace JobMaterialOrphanIssueSchema {
	export type Type = z.infer<JobMaterialOrphanIssueSchema>;
}
