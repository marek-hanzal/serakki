import { PackTranslationsSchema } from "~/pack-translation/schema/PackTranslationsSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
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
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { InfluenceSchema } from "~/influence/schema/InfluenceSchema";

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
			.describe("Reusable Atmosphere definitions selected by Board Spaces.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-atmosphere-uids",
				],
			}),
		ruleSets: z
			.array(RuleSetSchema)
			.refine(
				(ruleSets) => new Set(ruleSets.map(({ uid }) => uid)).size === ruleSets.length,
				"RuleSet UIDs must be unique.",
			)
			.default([])
			.describe("Reusable named conjunctions of anonymous Rules.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-ruleset-uids",
				],
			}),
		conditions: z
			.array(ConditionSchema)
			.refine(
				(conditions) =>
					new Set(conditions.map(({ uid }) => uid)).size === conditions.length,
				"Condition UIDs must be unique.",
			)
			.default([])
			.describe("Reusable named disjunctions of RuleSet references.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-condition-uids",
				],
			}),
		influences: z
			.array(InfluenceSchema)
			.refine(
				(influences) =>
					new Set(influences.map(({ uid }) => uid)).size === influences.length,
				"Influence UIDs must be unique.",
			)
			.default([])
			.describe(
				"Reusable Condition-gated duration modifiers, independently authored from gameplay bindings.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-influence-uids",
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
