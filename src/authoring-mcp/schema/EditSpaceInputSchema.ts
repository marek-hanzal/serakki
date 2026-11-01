import { z } from "zod";
import { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SpaceLayoutSchema } from "~/space/schema/SpaceLayoutSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const EditSpaceInputSchema = z
	.object({
		revision: NonNegativeIntegerSchema,
		spaceUid: IdSchema,
		patch: SpaceLayoutSchema.safeExtend({
			title: SpaceSchema.shape.title.optional(),
			mask: SpaceMaskSchema.optional().describe(
				"Complete replacement disabled cells; empty array enables the full rectangle.",
			),
			atmosphereUid: SpaceSchema.shape.atmosphereUid.optional(),
			origin: SpaceSchema.shape.origin.nullable(),
			ruleSets: SpaceSchema.shape.ruleSets.unwrap().optional(),
			conditions: SpaceSchema.shape.conditions.unwrap().optional(),
			lines: SpaceSchema.shape.lines.unwrap().optional(),
			reactions: SpaceSchema.shape.reactions.nullable(),
			interval: SpaceSchema.shape.interval.nullable(),
			lifetime: SpaceSchema.shape.lifetime.nullable(),
			width: SpaceSchema.shape.width.optional(),
			height: SpaceSchema.shape.height.optional(),
			board: SpaceSchema.shape.board
				.optional()
				.describe(
					"Complete replacement placements; use edit_space_cells for local changes.",
				),
		})
			.refine((patch) => Object.keys(patch).length > 0, "Supply at least one space field.")
			.meta({
				...SpaceLayoutSchema.meta(),
				minProperties: 1,
				description:
					"JSON Schema describes patch structure; canonical validation also requires distinct cells inside the completed dimensions. Omitted fields come from the saved space; item UIDs must exist in the project.",
			}),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:edit-space-input",
		$id: "urn:serakki:schema:mcp:edit-space-input",
		title: "Edit space input",
		description:
			"Patch one space at an exact project revision. Omitted fields stay unchanged; shrinking trims retained mask coordinates but never removes initial Items; stranded Items reject the write. UID cannot change.",
	});

export type EditSpaceInputSchema = typeof EditSpaceInputSchema;
export namespace EditSpaceInputSchema {
	export type Type = z.infer<EditSpaceInputSchema>;
}
