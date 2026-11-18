import { Context, type Effect } from "effect";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { AppearanceAccentError } from "~/application-settings/error/AppearanceAccentError";

export interface AppearanceAccentPreferences {
	readonly readFx: Effect.Effect<AppearanceAccentSchema.Type, AppearanceAccentError>;
}

export const AppearanceAccentPreferences = Context.Service<AppearanceAccentPreferences>(
	"AppearanceAccentPreferences",
);
