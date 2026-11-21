import { z } from "zod";
import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { CursorSizeSchema } from "~/application-settings/schema/CursorSizeSchema";
import { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";

/**
 * One accepted change to the shared snapshot. An absent field, sound channel or graphics setting
 * keeps its stored value; no field carries a default, so a patch never resets another choice.
 */
export const PreferencesPatchSchema = z.strictObject({
	sound: PreferencesSchema.shape.sound.partial().optional(),
	cheats: CheatAvailabilitySchema.optional(),
	lastPackageId: OpaqueIdSchema.nullable().optional(),
	language: GameLanguageSchema.optional(),
	cursorSize: CursorSizeSchema.optional(),
	tutorialSeen: z.boolean().optional(),
	simpleMode: z.boolean().optional(),
	graphics: GraphicsSettingsSchema.partial().optional(),
});

export type PreferencesPatchSchema = typeof PreferencesPatchSchema;
export namespace PreferencesPatchSchema {
	export type Type = z.infer<PreferencesPatchSchema>;
}
