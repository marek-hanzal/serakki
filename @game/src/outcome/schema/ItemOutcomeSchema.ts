import { z } from "zod";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { DropDestinationSchema } from "./DropDestinationSchema";
import { DropTargetSchema } from "./DropTargetSchema";
const BaseSchema = z.object({
	available: IdSchema.optional(),
	type: z.literal("item"),
	placement: PlacementSchema.default("drop"),
	destination: DropDestinationSchema.optional(),
});
const SpawnSchema = BaseSchema.extend({
	subject: z.literal("item"),
	itemUid: IdSchema,
	quantity: QuantitySchema,
});
export const ItemOutcomeSchema = z
	.union([
		SpawnSchema.extend({
			target: z.never().optional(),
		}).strict(),
		SpawnSchema.extend({
			placement: z.literal("drop").default("drop"),
			destination: z.never().optional(),
			target: DropTargetSchema,
		}).strict(),
		BaseSchema.extend({
			subject: z.literal("self"),
			target: z.never().optional(),
			destination: z
				.union([
					DropDestinationSchema.options[0],
					DropDestinationSchema.options[1],
					DropDestinationSchema.options[3],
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
