import { Context, type Effect } from "effect";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";

/** Each field patches the shared snapshot without replacing another rendering choice. */
export interface GraphicsPreferences {
	readonly readFx: Effect.Effect<GraphicsSettingsSchema.Type, unknown>;
	readonly writeFx: (
		setting: keyof GraphicsSettingsSchema.Type,
		enabled: boolean,
	) => Effect.Effect<void, unknown>;
}

export const GraphicsPreferences = Context.Service<GraphicsPreferences>("GraphicsPreferences");
