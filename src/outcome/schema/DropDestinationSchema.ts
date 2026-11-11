import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { InventorySpaceUidSchema } from "~/space/schema/InventorySpaceUidSchema";
export const DropDestinationSchema = z
	.union([
		z.literal("previous"),
		z
			.object({
				type: z.literal("space"),
				spaceUid: IdSchema,
			})
			.strict(),
		z
			.object({
				type: z.literal("inventory"),
				spaceUid: InventorySpaceUidSchema,
				owner: z
					.enum([
						"self",
						"interaction-target",
					])
					.describe(
						"The exact Self or captured interaction target owns the room. interaction-target requires an Apply/Receive Line use.",
					),
			})
			.strict(),
		z
			.object({
				type: z.literal("parent"),
			})
			.strict()
			.describe(
				"One level out of the physical origin Inventory, beside its exact owner at its current Board cell. Missing owner blocks; never follows player navigation.",
			),
	])
	.meta({
		id: "DropDestinationSchema",
		description:
			"Explicit Item placement destination; omission keeps the captured placement anchor. This never navigates the player.",
	});
export type DropDestinationSchema = typeof DropDestinationSchema;
export namespace DropDestinationSchema {
	export type Type = z.infer<DropDestinationSchema>;
}
