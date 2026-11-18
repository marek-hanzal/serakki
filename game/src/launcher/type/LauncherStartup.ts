import type { Effect } from "effect";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";

export namespace LauncherStartup {
	export interface Result {
		readonly accent: AppearanceAccentSchema.Type;
		readonly defaultPackageId: string | null;
		readonly cheatsAvailable: boolean;
		readonly sound: SoundSettings;
		readonly windowMode?: WindowModeSchema.Type;
	}

	export interface Props {
		readonly heroUrl: string;
		readonly bootstrapFx?: Effect.Effect<Result, unknown, never>;
	}
}
