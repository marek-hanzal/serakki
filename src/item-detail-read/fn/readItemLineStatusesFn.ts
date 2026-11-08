import { match } from "ts-pattern";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import type { readItemDetailJobsFx } from "~/item-detail-read/fx/readItemDetailJobsFx";

export namespace readItemLineStatusesFn {
	export interface Status {
		readonly productionUid: IdSchema.Type;
		readonly state: "idle" | JobStatusEnumSchema.Type;
		readonly jobId?: IdSchema.Type;
	}
}

/** Work identity and state belong to paid Jobs; countdowns subscribe separately. */
export const readItemLineStatusesFn = (
	work: readItemDetailJobsFx.Result,
): readonly readItemLineStatusesFn.Status[] =>
	match(work)
		.with(
			{
				kind: "unavailable",
			},
			() => [],
		)
		.with(
			{
				kind: "available",
			},
			(work) =>
				work.active.map((job) => ({
					productionUid: job.productionUid,
					state: job.status,
					jobId: job.jobId,
				})),
		)
		.exhaustive();
