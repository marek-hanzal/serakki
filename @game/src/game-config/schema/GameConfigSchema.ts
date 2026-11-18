import { GroupSchema } from "~/group/schema/GroupSchema";
import { PackTranslationsSchema } from "~/pack-translation/schema/PackTranslationsSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { MetaSchema } from "~/game-config/schema/MetaSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RolesSchema } from "~/game-config/schema/RolesSchema";
import { MusicSchema } from "~/game-config/schema/MusicSchema";
import { SfxSchema } from "~/game-config/schema/SfxSchema";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { CursorSchema } from "~/game-config/schema/CursorSchema";
import { CounterSchema } from "~/counter/schema/CounterSchema";

/**
 * The root schema for a game's configuration.
 *
 * New game-wide configuration fields are added here as the schema is expanded.
 */
export const GameConfigSchema = z
	.object({
		groups: z
			.array(GroupSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Group UIDs must be unique in the project.",
			)
			.describe(
				"Project Group identities and names; Item definitions own their memberships.",
			),
		counters: z
			.array(CounterSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Counter UIDs must be unique in the project.",
			)
			.describe("Project Counter identities and names; numerical defaults belong to Items."),
		/**
		 * Optional JSON Schema reference used by configuration authoring tools.
		 */
		$schema: z
			.string()
			.min(1)
			.optional()
			.describe("The optional JSON Schema reference used by configuration authoring tools."),
		/**
		 * Game metadata and the authoring size used when creating a Space definition.
		 */
		meta: MetaSchema.describe(
			"Game metadata and the authoring size used when creating a Space definition.",
		),
		/**
		 * Named media assignments used by the game shell.
		 */
		resources: RolesSchema.describe(
			"Resource roles for the Hero Image and optional preview icon Artwork. Resource inventories live in project.json.resources and pack.json.resources.",
		),
		cursors: z
			.partialRecord(CursorSlotEnumSchema, CursorSchema)
			.describe("Cursor overrides. Unassigned slots use the application's built-in artwork."),
		materials: z
			.array(MaterialSchema)
			.refine(
				(materials) => new Set(materials.map(({ uid }) => uid)).size === materials.length,
				"Material UIDs must be unique.",
			)
			.describe(
				"Reusable visual Materials that reference Artwork maps and define the appearance of Items and Board backgrounds.",
			)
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
			.describe("Reusable Atmosphere definitions selected by Board Spaces.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-atmosphere-uids",
				],
			}),
		/**
		 * Optional Music playlists and default selection.
		 */
		music: MusicSchema.optional().describe(
			"Optional Music playlists and default selection for this game.",
		),
		/**
		 * Optional SFX event assignments. Missing assignments remain silent.
		 */
		sfx: SfxSchema.optional().describe("Optional SFX event assignments for this game."),
		/**
		 * Reusable Space definitions provide the geometry and initial contents of their Boards.
		 */
		spaces: z
			.array(SpaceSchema)
			.refine(
				(spaces) => new Set(spaces.map((space) => space.uid)).size === spaces.length,
				"Space UIDs must be unique.",
			)
			.describe(
				"Named Space definitions with independent dimensions, starting Items and Atmosphere. Operations determine the instance owner.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-space-uids",
				],
			}),
		translations: PackTranslationsSchema.optional(),
		start: StartSchema.describe(
			"Initial game time, the home Space shown first, and the global Spaces initialized at game start. The initial Board contents come from each Space definition’s board field.",
		),
		/**
		 * Canonical game items keyed by their unique identifier.
		 */
		items: z
			.record(IdKeySchema, ItemSchema)
			.describe("Canonical game items keyed by their numeric project UID."),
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
