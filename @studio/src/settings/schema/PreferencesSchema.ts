import { z } from "zod";
import { CursorSize } from "~/settings/constant/CursorSize";
import { defaultGraphicsSettings } from "~/settings/constant/defaultGraphicsSettings";
import { CursorSizeSchema } from "~/settings/schema/CursorSizeSchema";
import { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";
import { SoundVolumeSchema } from "~/settings/schema/SoundVolumeSchema";

/** Studio owns only its presentation preferences; native window state has its own owner. */
export const PreferencesSchema = z.strictObject({
	sound: z.strictObject({
		master: SoundVolumeSchema,
		music: SoundVolumeSchema,
		sfx: SoundVolumeSchema,
	}),
	cursorSize: CursorSizeSchema.default(CursorSize.default),
	graphics: GraphicsSettingsSchema.default(defaultGraphicsSettings),
});

export type PreferencesSchema = typeof PreferencesSchema;
export namespace PreferencesSchema {
	export type Type = z.infer<PreferencesSchema>;
}
