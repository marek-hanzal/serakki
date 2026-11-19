import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { WindowModeSchema } from "~studio-electron/contract/window/WindowModeSchema";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";

export namespace LauncherStartup {
	export interface Result {
		readonly accent: AppearanceAccentSchema.Type;
		readonly sound: SoundSettings;
		readonly windowMode?: WindowModeSchema.Type;
	}

	export interface Props {
		readonly heroUrl: string;
	}
}
