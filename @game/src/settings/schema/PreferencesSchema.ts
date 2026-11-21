import { z } from "zod";
import { SoundVolumeSchema } from "~/settings/schema/SoundVolumeSchema";
import { CursorSizeSchema } from "~/settings/schema/CursorSizeSchema";
import { CursorSize } from "~/settings/constant/CursorSize";
import { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/settings/constant/defaultGraphicsSettings";
import { defaultSoundSettings } from "~/settings/constant/defaultSoundSettings";

/**
 * The preferences every desktop application stores; an application's own schema extends it.
 * Every field has a default, so parsing `{}` yields a fresh snapshot. Native window state has its
 * own owner.
 */
export const PreferencesSchema = z.strictObject({
	sound: z
		.strictObject({
			master: SoundVolumeSchema,
			music: SoundVolumeSchema,
			sfx: SoundVolumeSchema,
		})
		.default(defaultSoundSettings),
	cursorSize: CursorSizeSchema.default(CursorSize.default),
	graphics: GraphicsSettingsSchema.default(defaultGraphicsSettings),
});

export type PreferencesSchema = typeof PreferencesSchema;
export namespace PreferencesSchema {
	export type Type = z.infer<PreferencesSchema>;
}
