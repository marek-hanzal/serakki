import { z } from "zod";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const RuntimeSnapshotSchema = z
	.union([
		RuntimeSchema,
		z
			.object({
				selectedItem: RuntimeItemSchema,
				containingInputOwner: RuntimeItemSchema.nullable(),
				containingJob: JobSchema.nullable(),
				inventoryRootItems: RuntimeSchema.shape.items,
				inputItems: RuntimeSchema.shape.items,
				jobs: RuntimeSchema.shape.jobs,
				jobItems: RuntimeSchema.shape.items,
				queuedJobs: RuntimeSchema.shape.jobQueue,
				inboundDeliveries: RuntimeSchema.shape.items,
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
				defaultProductionByOwnerItemId: RuntimeSchema.shape.defaultProductionByOwnerItemId,
			})
			.strict(),
	])
	.meta({
		id: "RuntimeSnapshotSchema",
		description:
			"Complete canonical runtime or the exact ownership closure of one focused instance.",
	});
export type RuntimeSnapshotSchema = typeof RuntimeSnapshotSchema;
export namespace RuntimeSnapshotSchema {
	export type Type = z.infer<RuntimeSnapshotSchema>;
}
