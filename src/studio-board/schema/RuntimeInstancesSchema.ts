import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { LocationSchema } from "~/item-location/schema/LocationSchema";
export const RuntimeInstancesSchema = z
	.object({
		instances: z.array(
			z
				.object({
					itemId: IdSchema,
					itemUid: IdSchema,
					title: z.string(),
					location: LocationSchema,
					remainingUnits: NonNegativeIntegerSchema.nullable().describe(
						"Effective remaining Units; null means the item has no Units capability.",
					),
					remainingDurationMs: NonNegativeIntegerSchema.nullable().describe(
						"Remaining one-shot Lifetime duration; zero means it has fired, null means no Lifetime schedule.",
					),
				})
				.strict(),
		),
		missingItemIds: z
			.array(IdSchema)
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
