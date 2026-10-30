import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { z } from "zod";

import { MetaSchema } from "~/game-config/schema/MetaSchema";
import { RolesSchema } from "~/game-config/schema/RolesSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";

const editProjectInputSchemaId = "urn:serakki:schema:mcp:edit-project-input";

export const EditProjectInputSchema = z
	.object({
		revision: z
			.number()
			.int()
			.nonnegative()
			.describe(
				"The project revision copied from project_json. A stale revision rejects the edit.",
			),
		patch: z
			.object({
				meta: MetaSchema.omit({
					id: true,
				})
					.optional()
					.describe(
						"Complete replacement metadata. The stable game ID cannot be changed.",
					),
				resources: RolesSchema.optional().describe(
					"Complete replacement of every named non-item resource role.",
				),
				cursors: GameConfigSchema.shape.cursors
					.optional()
					.describe(
						"Complete cursor override replacement using Artwork UIDs and image-relative hotspot percentages; an empty object restores application defaults.",
					),
				music: GameConfigSchema.shape.music
					.nullable()
					.describe(
						"Complete Music configuration replacement: global playlist and named playlists with exact audio_collection (type music) UIDs. Omitted named entries are removed; null removes the whole Music configuration.",
					),
				sfx: GameConfigSchema.shape.sfx
					.nullable()
					.describe(
						"Complete SFX event assignment replacement using audio_collection (type sfx) UIDs; null removes every assignment.",
					),
				spaces: GameConfigSchema.shape.spaces.optional(),
				atmospheres: GameConfigSchema.shape.atmospheres.optional(),
				ruleSets: GameConfigSchema.shape.ruleSets.removeDefault().optional(),
				conditions: GameConfigSchema.shape.conditions.removeDefault().optional(),
				influences: GameConfigSchema.shape.influences.removeDefault().optional(),
				materials: GameConfigSchema.shape.materials
					.optional()
					.describe(
						"Complete Material catalogue replacement. Item compositions select these UIDs; every base, normal, roughness, metallic, specular, emissive and glow map references an Artwork UID. Surface emission, independent Glow and bloom are visual Material properties independent of Item Lighting.",
					),
				start: StartSchema.optional().describe(
					"Complete replacement of the initial board state.",
				),
			})
			.strict()
			.meta({
				minProperties: 1,
				description: "At least one complete project section to replace.",
			}),
	})
	.strict()
	.refine(({ patch }) => Object.keys(patch).length > 0, {
		message: "Patch must replace at least one project section.",
		path: [
			"patch",
		],
	})
	.meta({
		id: editProjectInputSchemaId,
		$id: editProjectInputSchemaId,
		title: "Edit project tool input",
		description:
			"A revision-guarded replacement patch for the editable non-item project configuration.",
	});

export type EditProjectInputSchema = typeof EditProjectInputSchema;
export namespace EditProjectInputSchema {
	export type Type = z.output<EditProjectInputSchema>;
}
