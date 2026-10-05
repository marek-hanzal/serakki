import { z } from "zod";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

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
							templateUid: IdSchema,
							space: NonNegativeIntegerSchema,
							activeTemplateUid: IdSchema.nullable(),
						})
						.strict(),
				),
				defaultLineByOwnerItemId: RuntimeSchema.shape.defaultLineByOwnerItemId,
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
