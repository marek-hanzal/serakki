import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
export const RuntimeInstancesSchema = z
	.object({
		instances: z.array(
			z
				.object({
					itemId: RuntimeIdSchema,
					revision: RevisionSchema,
					itemUid: IdSchema,
					title: z.string(),
					location: BoardLocationSchema,
					schedule: ScheduleStateSchema.nullable(),
				})
				.strict(),
		),
		missingItemIds: z
			.array(RuntimeIdSchema)
			.describe(
				"Requested identities absent from this runtime, independent of other filters. Existing identities excluded by filters are not missing.",
			),
	})
	.strict()
	.meta({
		id: "RuntimeInstancesSchema",
		description: "Compact point-in-time live instances without hydrated Item definitions.",
	});
export type RuntimeInstancesSchema = typeof RuntimeInstancesSchema;
export namespace RuntimeInstancesSchema {
	export type Type = z.infer<RuntimeInstancesSchema>;
}
