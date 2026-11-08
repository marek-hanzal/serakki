import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** The MCP create input uses shared Item defaults and its own Material fallback. */
export const CreateItemInputSchema = z
	.object(ItemSchema.shape)
	.omit({
		artwork: true,
		uid: true,
	})
	.extend({
		token: IdSchema.describe(
			"The token from a current project read or successful authoring receipt.",
		),
		ui: ItemSchema.shape.ui
			.optional()
			.describe("New Item presentation; the draft seeds explicit detail when omitted."),
		trigger: ItemSchema.shape.trigger
			.optional()
			.describe("New Item primary activation; the draft seeds explicit open when omitted."),
		progress: ItemSchema.shape.progress
			.optional()
			.describe("Optional Board progress visibility for a new Item; starts at default."),
		artwork: ItemSchema.shape.artwork
			.optional()
			.describe("Optional Item artwork; defaults to the first Material in the open project."),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:create-item-input",
		$id: "urn:serakki:schema:mcp:create-item-input",
		title: "Create item tool input",
		"x-serakki-canonical-validation": [
			"action-has-one-production-recipe",
		],
		description:
			"Authoring fields and snapshot token for creating one Item. Final canonical admission requires exactly one Production recipe when UI or trigger is action.",
	});
export type CreateItemInputSchema = typeof CreateItemInputSchema;
export namespace CreateItemInputSchema {
	export type Type = z.output<CreateItemInputSchema>;
}
