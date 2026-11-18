import { Context, type Effect, type Scope } from "effect";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";

export interface WindowModePreferences {
	readonly readFx: Effect.Effect<WindowModeSchema.Type, unknown>;
	readonly writeFx: (mode: WindowModeSchema.Type) => Effect.Effect<void, unknown>;
	readonly subscribeFx: (
		listenerFn: (mode: WindowModeSchema.Type) => void,
	) => Effect.Effect<void, unknown, Scope.Scope>;
}

export const WindowModePreferences =
	Context.Service<WindowModePreferences>("WindowModePreferences");
