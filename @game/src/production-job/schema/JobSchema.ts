import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** One active product-line run owned by one live runtime item. */
export const JobSchema = z
	.object({
		id: RuntimeIdSchema.describe("The stable identity of this active product-line run."),
		ownerItemId: RuntimeIdSchema.describe("The runtime item that owns this product-line run."),
		productionUid: IdSchema.describe(
			"The authored Production recipe UID that admitted this paid run.",
		),
		durationMs: TimeSchema.describe("The duration captured when this job started."),
		remainingMs: TimeSchema.describe("The real work time still required by this job."),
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
