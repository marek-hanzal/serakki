import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";
import { InventorySpaceUidSchema } from "./InventorySpaceUidSchema";

/** Definition selection belongs to an operation; Previous retains an exact committed instance. */
export const SpaceDestinationSchema = z
	.union([
		z
			.object({
				type: z.literal("space"),
				spaceUid: IdSchema,
			})
			.strict(),
		z.literal("previous"),
		z
			.object({
				type: z.literal("inventory"),
				spaceUid: InventorySpaceUidSchema,
			})
			.strict(),
	])
	.meta({
		id: "SpaceDestinationSchema",
		description: "A named shared Space, exact Item-owned Inventory, or previous live instance.",
	});
export type SpaceDestinationSchema = typeof SpaceDestinationSchema;
export namespace SpaceDestinationSchema {
	export type Type = z.infer<SpaceDestinationSchema>;
}
