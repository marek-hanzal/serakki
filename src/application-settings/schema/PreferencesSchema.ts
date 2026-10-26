import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { z } from "zod";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** The shared user snapshot; native window state has its own owner. */
export const PreferencesSchema = z.strictObject({
	sound: z.strictObject({
		master: SoundVolumeSchema,
		music: SoundVolumeSchema,
		sfx: SoundVolumeSchema,
	}),
	cheats: CheatAvailabilitySchema,
	accent: AppearanceAccentSchema,
	lastPackageId: IdSchema.nullable(),
	language: GameLanguageSchema.default("en"),
});

export type PreferencesSchema = typeof PreferencesSchema;
export namespace PreferencesSchema {
	export type Type = z.infer<PreferencesSchema>;
}
