import { z } from "zod";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

export const RuntimeInspectionSchema = z
	.object({
		item: StateItemSchema.pick({
			id: true,
			itemUid: true,
		})
			.extend({
				revision: RevisionSchema,
			})
			.strict(),
		counters: StateItemSchema.shape.counters.unwrap().optional(),
		position: StateItemSchema.shape.location.optional(),
		jobs: StateSchema.shape.jobs.optional(),
	})
	.strict()
	.meta({
		id: "RuntimeInspectionSchema",
		description:
			"Exact live item identity plus requested sections only. Empty counters/jobs are explicit; jobs belong only to this item, excluding inventory descendants.",
	});
export type RuntimeInspectionSchema = typeof RuntimeInspectionSchema;
export namespace RuntimeInspectionSchema {
	export type Type = z.infer<RuntimeInspectionSchema>;
}
