import { z } from "zod";
import { McpLineAuthoringSchema } from "~/authoring-mcp/schema/McpLineAuthoringSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Human-facing create input; omitted fields use the Studio draft values. */
export const CreateItemInputSchema = z
	.object(ItemSchema.shape)
	.omit({
		artwork: true,
		lines: true,
		uid: true,
	})
	.extend({
		ui: ItemSchema.shape.ui
			.optional()
			.describe(
				"New Item presentation; the draft seeds explicit simple-production when omitted.",
			),
		trigger: ItemSchema.shape.trigger
			.optional()
			.describe("New Item primary activation; the draft seeds explicit open when omitted."),
		progress: ItemSchema.shape.progress
			.optional()
			.describe("Optional Board progress visibility for a new Item; starts at default."),
		artwork: ItemSchema.shape.artwork
			.optional()
			.describe("Optional Item artwork; defaults to the first Material in the open project."),
		lines: z
			.array(
				McpLineAuthoringSchema.extend({
					uid: LineSchema.shape.uid,
				}),
			)
			.optional()
			.describe(
				"Optional standalone Line definitions with explicit immutable UIDs. Production and timer bindings refer to these exact local UIDs; Item creation preserves them.",
			),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:create-item-input",
		$id: "urn:serakki:schema:mcp:create-item-input",
		title: "Create item tool input",
		description: "Authoring fields accepted when creating one item.",
	});
export type CreateItemInputSchema = typeof CreateItemInputSchema;
export namespace CreateItemInputSchema {
	export type Type = z.output<CreateItemInputSchema>;
}
