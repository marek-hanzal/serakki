import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** One active product-line run owned by one live runtime item. */
export const JobSchema = z
	.object({
		id: IdSchema.describe("The stable identity of this active product-line run."),
		ownerItemId: IdSchema.describe("The runtime item that owns this product-line run."),
		executionUid: IdSchema.describe(
			"The source bucket that admitted this run and owns its input slots.",
		),
		lineUid: IdSchema.describe("The exact Line definition captured when this run started."),
		durationMs: TimeSchema.describe("The duration captured when this job started."),
		remainingMs: TimeSchema.describe("The real work time still required by this job."),
		depletedOwner: z
			.literal(true)
			.optional()
			.describe(
				"This start spent its own owner from positive Units to zero. Completion or explicit cancellation settles that one reaction after its original operation.",
			),
	})
	.strict()
	.meta({
		id: "JobSchema",
		description: "One active product-line run owned by one live runtime item.",
	});

export type JobSchema = typeof JobSchema;
export namespace JobSchema {
	export type Type = z.infer<JobSchema>;
}
