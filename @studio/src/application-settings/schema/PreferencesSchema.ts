import { z } from "zod";
import { CursorSize } from "~/application-settings/constant/CursorSize";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { CursorSizeSchema } from "~/application-settings/schema/CursorSizeSchema";
import { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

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
