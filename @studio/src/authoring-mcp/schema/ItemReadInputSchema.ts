import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ItemEntryCollectionSchema } from "~studio/item-authoring/schema/ItemEntryCollectionSchema";

export const ItemReadInputSchema = z
	.strictObject({
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
		fields: z
			.array(ItemSchema.keyof())
			.min(1)
			.optional()
			.describe(
				"Select exact top-level authored fields; the result {token,fields,item} is a projection, not a complete Item, so preserve selected nested values when preparing patches. Omit for the Item summary.",
			),
		at: ItemEntryCollectionSchema.optional().describe(
			"Read one UID-addressed collection: without uid {token,itemUid,at,entries:[{uid,title}]} in authored order; an absent collection is an empty index.",
		),
		uid: IdSchema.optional().describe(
			"With at: read only that one complete entry as {token,itemUid,at,uid,value}.",
		),
	})
	.refine(({ at, fields }) => at === undefined || fields === undefined, {
		path: [
			"at",
		],
		message: "at and fields are separate reads; send one.",
	})
	.refine(({ at, uid }) => uid === undefined || at !== undefined, {
		path: [
			"uid",
		],
		message: "uid requires at.",
	})
	.meta({
		$id: "urn:serakki:schema:mcp:item-read-input",
		title: "Item read tool input",
		description:
			"Read an Item summary, selected top-level authored fields, a collection index or one addressed entry.",
		"x-serakki-canonical-validation": [
			"at-excludes-fields",
			"uid-requires-at",
		],
	});
export type ItemReadInputSchema = typeof ItemReadInputSchema;
export namespace ItemReadInputSchema {
	export type Type = z.output<ItemReadInputSchema>;
}
