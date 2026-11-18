import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const RuntimeSnapshotSchema = z
	.union([
		StateSchema,
		z
			.object({
				selectedItem: StateItemSchema,
				inventoryRootItems: z.array(StateItemSchema),
				jobs: StateSchema.shape.jobs,
				ownedInventorySpaces: z.array(
					z
						.object({
							ownerItemId: RuntimeIdSchema,
							spaceUid: IdSchema,
							space: RuntimeIdSchema,
							activeSpaceUid: IdSchema,
						})
						.strict(),
				),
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
