import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { z } from "zod";

import { MetaSchema } from "~/game-config/schema/MetaSchema";
import { RolesSchema } from "~/game-config/schema/RolesSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";

const editProjectInputSchemaId = "urn:serakki:schema:mcp:edit-project-input";

export const EditProjectInputSchema = z
	.object({
		token: OpaqueIdSchema.describe(
			"Copy the token from the preceding authoring read or receipt.",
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
					"Complete replacement of the resource roles for the Hero Image and optional project icon Artwork. These fields assign UIDs from the project’s media inventory.",
				),
				cursors: GameConfigSchema.shape.cursors
					.optional()
					.describe(
						"Complete cursor override replacement using Artwork UIDs and image-relative hotspot percentages; an empty object restores application defaults.",
					),
				music: GameConfigSchema.shape.music
					.nullable()
					.describe(
						"Complete Music configuration replacement: playlists keyed by UID and optional defaultPlaylistUid, with exact audio_collection (type music) track UIDs. No default means a silent start. Omitted playlist entries are removed; null removes the whole Music configuration.",
					),
				sfx: GameConfigSchema.shape.sfx
					.nullable()
					.describe(
						"Complete SFX event assignment replacement using audio_collection (type sfx) UIDs; null removes every assignment.",
					),
				groups: GameConfigSchema.shape.groups
					.optional()
					.describe(
						"Complete Group identity/name catalogue. Referenced identities cannot be deleted; empty groups remain valid.",
					),
				counters: GameConfigSchema.shape.counters
					.optional()
					.describe(
						"Complete project Counter identity/name catalog. Referenced identities cannot be deleted.",
					),
				spaces: GameConfigSchema.shape.spaces.optional(),
				atmospheres: GameConfigSchema.shape.atmospheres.optional(),
				materials: GameConfigSchema.shape.materials
					.optional()
					.describe(
						"Complete Material catalogue replacement. Item compositions select these UIDs; every base, normal, roughness, metallic, specular, translucency, thickness, emissive and glow map references an Artwork UID. Surface emission, independent Glow and bloom are visual Material properties independent of Item Lighting.",
					),
				start: StartSchema.optional().describe(
					"Complete replacement of the initial game time, Home Space and list of global Spaces to initialize. Each Space definition supplies its own starting Board contents.",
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
			"A token-guarded replacement patch for the editable non-item project configuration.",
	});

export type EditProjectInputSchema = typeof EditProjectInputSchema;
export namespace EditProjectInputSchema {
	export type Type = z.output<EditProjectInputSchema>;
}
