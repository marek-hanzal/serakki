import { z } from "zod";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";
import { DropDestinationSchema } from "./DropDestinationSchema";
import { DropTargetSchema } from "./DropTargetSchema";
const BaseSchema = z.object({
	type: z.literal("item"),
	placement: PlacementSchema.default("drop"),
	destination: DropDestinationSchema.optional(),
	...OutcomeConditionsSchema.shape,
});
const SpawnSchema = BaseSchema.extend({
	subject: z.literal("item"),
	itemUid: IdSchema,
	quantity: QuantitySchema,
});
export const ItemOutcomeSchema = z
	.union([
		SpawnSchema.extend({
			position: z.never().optional(),
			target: z.never().optional(),
		}).strict(),
		SpawnSchema.extend({
			placement: z.literal("drop").default("drop"),
			destination: z
				.object({
					type: z.literal("space"),
					spaceUid: IdSchema,
				})
				.strict(),
			position: PositionSchema.describe(
				"Explicit global drop origin; only the first newly placed Item attempts ordinary Apply/Receive at this address after complete quantity placement.",
			),
			target: z.never().optional(),
		}).strict(),
		SpawnSchema.extend({
			placement: z.literal("drop").default("drop"),
			destination: z.never().optional(),
			position: z.never().optional(),
			target: DropTargetSchema,
		}).strict(),
		BaseSchema.extend({
			subject: z.literal("self"),
			position: z.never().optional(),
			target: z.never().optional(),
			destination: z
				.union([
					DropDestinationSchema.options[0],
					DropDestinationSchema.options[1],
					DropDestinationSchema.options[2].extend({
						owner: z.literal("interaction-target"),
					}),
				])
				.optional(),
		}).strict(),
	])
	.meta({
		id: "ItemOutcomeSchema",
		description:
			"Drop or Drop Random explicitly spawns Item identities or relocates exactly one existing Self, preserving its state. Self has no itemUid or quantity.",
	});
export type ItemOutcomeSchema = typeof ItemOutcomeSchema;
export namespace ItemOutcomeSchema {
	export type Type = z.infer<ItemOutcomeSchema>;
}
