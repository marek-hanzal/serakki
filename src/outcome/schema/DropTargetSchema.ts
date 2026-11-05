import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { QuerySchema } from "~/item-query/schema/QuerySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Target an exact cell or select one real Board identity for an Item spawn. */
export const DropTargetSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal("query"),
				query: QuerySchema,
			})
			.strict(),
		z
			.object({
				type: z.literal("space"),
				spaceUid: IdSchema,
				selector: SelectorSchema,
			})
			.strict(),
		z.strictObject({
			type: z.literal("position"),
			spaceUid: IdSchema,
			...PositionSchema.shape,
		}),
	])
	.meta({
		id: "DropTargetSchema",
		description:
			"Position addresses an exact cell in a global Space. Query selects the nearest Board Item from the action origin; Space selects a Board Item by y/x/ID in a global Space. First use initializes a missing Space transactionally. Missing or changed Item targets block the owning attempt.",
	});
export type DropTargetSchema = typeof DropTargetSchema;
export namespace DropTargetSchema {
	export type Type = z.infer<DropTargetSchema>;
	export type Position = Extract<
		Type,
		{
			type: "position";
		}
	>;
}
