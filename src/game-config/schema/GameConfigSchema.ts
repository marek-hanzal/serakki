import { PackTranslationsSchema } from "~/pack-translation/schema/PackTranslationsSchema";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { MetaSchema } from "~/game-config/schema/MetaSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RolesSchema } from "~/game-config/schema/RolesSchema";
import { MusicSchema } from "~/game-config/schema/MusicSchema";
import { SfxSchema } from "~/game-config/schema/SfxSchema";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { CursorSchema } from "~/game-config/schema/CursorSchema";

/**
 * The root schema for a game's configuration.
 *
 * New game-wide configuration fields are added here as the schema is expanded.
 */
export const GameConfigSchema = z
	.object({
		/**
		 * Optional JSON Schema reference used by configuration authoring tools.
		 */
		$schema: z
			.string()
			.min(1)
			.optional()
			.describe("The optional JSON Schema reference used by configuration authoring tools."),
		/**
		 * Core metadata and player-available layouts for this game.
		 */
		meta: MetaSchema.describe("Core metadata and player-available layouts for this game."),
		/**
		 * Explicit non-item resource roles used by the game shell.
		 */
		resources: RolesSchema.describe("Explicit non-item resource roles used by the game shell."),
		cursors: z
			.partialRecord(CursorSlotEnumSchema, CursorSchema)
			.describe("Cursor overrides. Unassigned slots use the application's built-in artwork."),
		materials: z
			.array(MaterialSchema)
			.refine(
				(materials) => new Set(materials.map(({ uid }) => uid)).size === materials.length,
				"Material UIDs must be unique.",
			)
			.describe("Reusable Materials selected by Item artwork compositions.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-material-uids",
				],
			}),
		atmospheres: z
			.array(AtmosphereSchema)
			.refine(
				(atmospheres) =>
					new Set(atmospheres.map(({ uid }) => uid)).size === atmospheres.length,
				"Atmosphere UIDs must be unique.",
			)
			.describe("Reusable Atmosphere definitions selected by Board Templates.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-atmosphere-uids",
				],
			}),
		/**
		 * Optional global Music pool and named authoring playlists.
		 */
		music: MusicSchema.optional().describe(
			"Optional global Music pool and named playlists for this game.",
		),
		/**
		 * Optional SFX event assignments. Missing assignments remain silent.
		 */
		sfx: SfxSchema.optional().describe("Optional SFX event assignments for this game."),
		/**
		 * Reusable authored boards, packaged for future application by gameplay.
		 */
		templates: z
			.array(TemplateSchema)
			.refine(
				(templates) =>
					new Set(templates.map((template) => template.uid)).size === templates.length,
				"Template UIDs must be unique.",
			)
			.optional()
			.describe(
				"Reusable board templates with independent dimensions and no space identity. Canonical validation requires unique template UIDs.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-template-uids",
				],
			}),
		translations: PackTranslationsSchema.optional(),
		start: StartSchema.describe("The initial Board contents created for a new game."),
		/**
		 * Canonical game items keyed by their unique identifier.
		 */
		items: z
			.record(IdSchema, ItemSchema)
			.describe("Canonical game items keyed by a non-empty identifier."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:game-config",
		title: "Serakki game configuration",
		description: "The root configuration for a game.",
	});

export type GameConfigSchema = typeof GameConfigSchema;

export namespace GameConfigSchema {
	export type Type = z.infer<GameConfigSchema>;
}
