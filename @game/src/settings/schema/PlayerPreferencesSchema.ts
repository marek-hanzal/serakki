import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { PreferencesSchema } from "~/settings/schema/PreferencesSchema";

/** Game's player preferences on top of the shared core, one snapshot in game/preferences.json. */
export const PlayerPreferencesSchema = PreferencesSchema.extend({
	cheats: z
		.boolean()
		.default(false)
		.describe(
			"The global player permission for cheat tooling and engine commands, independent of saves.",
		),
	lastPackageId: OpaqueIdSchema.nullable().default(null),
	language: GameLanguageSchema.default("en"),
	tutorialSeen: z.boolean().default(false),
	simpleMode: z.boolean().default(false),
});

export type PlayerPreferencesSchema = typeof PlayerPreferencesSchema;
export namespace PlayerPreferencesSchema {
	export type Type = z.infer<PlayerPreferencesSchema>;
}
