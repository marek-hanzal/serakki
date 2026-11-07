import { z } from "zod";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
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
				inventoryRootItems: z.array(itemSchema),
				jobs: StateSchema.shape.jobs,
				queuedJobs: StateSchema.shape.jobQueue,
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
