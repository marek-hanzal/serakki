import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/** A committed Job's material cohort does not equal one input's exact requirement. */
export const JobMaterialQuantityIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"JobMaterialQuantity",
		]),
		jobId: IdSchema,
		ownerItemId: IdSchema,
		inputIndex: NonNegativeIntegerSchema,
		quantity: NonNegativeIntegerSchema,
		required: PositiveIntegerSchema,
	})
	.strict()
	.meta({
		id: "JobMaterialQuantityIssueSchema",
		description: "One active Job owns too few or too many material roots for its input.",
	});

export type JobMaterialQuantityIssueSchema = typeof JobMaterialQuantityIssueSchema;
export namespace JobMaterialQuantityIssueSchema {
	export type Type = z.infer<JobMaterialQuantityIssueSchema>;
}
