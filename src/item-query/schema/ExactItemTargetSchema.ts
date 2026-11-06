import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { DistanceSchema } from "~/item-location/schema/DistanceSchema";

export const ExactItemTargetSchema = z
	.discriminatedUnion("type", [
		z.strictObject({
			type: z.literal("self"),
		}),
		z.strictObject({
			type: z.literal("query"),
			itemUid: IdSchema,
			distance: DistanceSchema,
		}),
	])
	.meta({
		id: "ExactItemTargetSchema",
		description:
			"Self identifies the exact caller-supplied subject. Query selects instances of one exact Item definition within the specified reach on the origin Board. The consumer defines the candidate population and the meaning of an empty result.",
	});
export type ExactItemTargetSchema = typeof ExactItemTargetSchema;
export namespace ExactItemTargetSchema {
	export type Type = z.infer<ExactItemTargetSchema>;
}
