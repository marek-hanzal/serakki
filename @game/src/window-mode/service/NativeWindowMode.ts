import { Context, type Effect, type Scope } from "effect";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";

/**
 * The renderer's native window-mode capability: a write requests that Electron main store and apply
 * one mode, and subscribers observe every mode main publishes. The stored mode is read from Preferences.
 */
export interface NativeWindowMode {
	readonly writeFx: (mode: WindowModeSchema.Type) => Effect.Effect<void, unknown>;
	readonly subscribeFx: (
		listenerFn: (mode: WindowModeSchema.Type) => void,
	) => Effect.Effect<void, unknown, Scope.Scope>;
}

export const NativeWindowMode = Context.Service<NativeWindowMode>("NativeWindowMode");
