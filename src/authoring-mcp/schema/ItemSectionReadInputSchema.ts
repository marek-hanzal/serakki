import { ProjectDetailTokenSchema } from "~/authoring-mcp/schema/ProjectDetailTokenSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSectionSchema } from "./ItemSectionSchema";
import { ItemCollectionSectionSchema } from "./ItemCollectionSectionSchema";

export const ItemSectionReadInputSchema = z
	.strictObject({
		itemUid: IdSchema,
		section: ItemSectionSchema,
		uid: IdSchema.optional().describe(
			"The selected record’s uid, including a Production, Reaction or Interval. Omit to read the whole section or request its index. Singleton capabilities have no selectable UID.",
		),
		view: z
			.literal("index")
			.optional()
			.describe(
				"List only uid and title in authored order. Requires a collection section and no uid.",
			),
		token: ProjectDetailTokenSchema,
	})
	.refine(
		({ view, uid, section }) =>
			view === undefined ||
			(uid === undefined && ItemCollectionSectionSchema.safeParse(section).success),
		{
			path: [
				"view",
			],
			message: "view: index requires a collection section without uid.",
		},
	)
	.meta({
		id: "urn:serakki:schema:mcp:item-section-read-input",
		description:
			"Read one authored section, an index of its collection, or an exact local definition with the current project token.",
		"x-serakki-canonical-validation": [
			"view: index requires a collection section without uid",
		],
	});
export type ItemSectionReadInputSchema = typeof ItemSectionReadInputSchema;
export namespace ItemSectionReadInputSchema {
	export type Type = z.output<ItemSectionReadInputSchema>;
}
