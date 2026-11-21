import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { z } from "zod";
import { SoundVolumeSchema } from "~/settings/schema/SoundVolumeSchema";
import { CheatAvailabilitySchema } from "~/settings/schema/CheatAvailabilitySchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { CursorSizeSchema } from "~/settings/schema/CursorSizeSchema";
import { CursorSize } from "~/settings/constant/CursorSize";
import { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/settings/constant/defaultGraphicsSettings";

/** The shared user snapshot; native window state has its own owner. */
export const PreferencesSchema = z.strictObject({
	sound: z.strictObject({
		master: SoundVolumeSchema,
		music: SoundVolumeSchema,
		sfx: SoundVolumeSchema,
	}),
	cheats: CheatAvailabilitySchema,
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
