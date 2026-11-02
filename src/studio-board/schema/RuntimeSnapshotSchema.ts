import { z } from "zod";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

const itemSchema = StateItemSchema.extend({
	revision: RevisionSchema,
	movementHoldId: IdSchema.optional(),
});
const worldSchema = StateSchema.omit({
	items: true,
}).extend({
	items: z.array(itemSchema),
});

export const RuntimeSnapshotSchema = z
	.union([
		worldSchema,
		z
			.object({
				selectedItem: itemSchema,
				containingInputOwner: itemSchema.nullable(),
				containingJob: JobSchema.nullable(),
				inventoryRootItems: z.array(itemSchema),
				inputItems: z.array(itemSchema),
				jobs: StateSchema.shape.jobs,
				jobItems: z.array(itemSchema),
				queuedJobs: StateSchema.shape.jobQueue,
				inboundDeliveries: z.array(itemSchema),
				ownedInventorySpaces: z.array(
					z
						.object({
							ownerItemId: IdSchema,
							spaceUid: IdSchema,
							space: IdSchema,
							activeSpaceUid: IdSchema.nullable(),
						})
						.strict(),
				),
				defaultProductionByOwnerItemId: StateSchema.shape.defaultProductionByOwnerItemId,
			})
			.strict(),
	])
	.meta({
		id: "RuntimeSnapshotSchema",
		description:
			"Complete canonical state or exact live ownership closure, with identity revisions and no hydrated definitions.",
	});
export type RuntimeSnapshotSchema = typeof RuntimeSnapshotSchema;
export namespace RuntimeSnapshotSchema {
	export type Type = z.infer<RuntimeSnapshotSchema>;
}
