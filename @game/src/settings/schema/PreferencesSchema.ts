import { z } from "zod";
import { SoundVolumeSchema } from "~/settings/schema/SoundVolumeSchema";
import { CursorSizeSchema } from "~/settings/schema/CursorSizeSchema";
import { CursorSize } from "~/settings/constant/CursorSize";
import { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/settings/constant/defaultGraphicsSettings";
import { defaultSoundSettings } from "~/settings/constant/defaultSoundSettings";
import { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";

/**
 * The preferences every desktop application stores; an application's own schema extends it.
 * Every field has a default, so parsing `{}` yields a fresh snapshot.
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
	/**
	 * The mode Electron main opens the window in. Only main's window-mode controller writes it, in the
	 * same step that publishes the mode and applies it natively; a renderer requests a mode through its
	 * native window capability; the renderer preferences write refuses it.
	 */
	windowMode: WindowModeSchema.default("default"),
});

export type PreferencesSchema = typeof PreferencesSchema;
export namespace PreferencesSchema {
	export type Type = z.infer<PreferencesSchema>;
}
