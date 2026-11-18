import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { z } from "zod";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { CursorSizeSchema } from "~/application-settings/schema/CursorSizeSchema";
import { CursorSize } from "~/application-settings/constant/CursorSize";
import { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";

/** The shared user snapshot; native window state has its own owner. */
export const PreferencesSchema = z.strictObject({
	sound: z.strictObject({
		master: SoundVolumeSchema,
		music: SoundVolumeSchema,
		sfx: SoundVolumeSchema,
	}),
	cheats: CheatAvailabilitySchema,
	accent: AppearanceAccentSchema,
	lastPackageId: OpaqueIdSchema.nullable(),
	language: GameLanguageSchema.default("en"),
	cursorSize: CursorSizeSchema.default(CursorSize.default),
	tutorialSeen: z.boolean().default(false),
	simpleMode: z.boolean().default(false),
	graphics: GraphicsSettingsSchema.default(defaultGraphicsSettings),
});

export type PreferencesSchema = typeof PreferencesSchema;
export namespace PreferencesSchema {
	export type Type = z.infer<PreferencesSchema>;
}
