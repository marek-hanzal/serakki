import type { Effect } from "effect";
import type * as Atom from "effect/reactivity/Atom";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import type { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";

/** One command admitted by the sole Settings command authority. */
export type SettingsCommand =
	| {
			readonly action: "graphics";
			readonly setting: keyof GraphicsSettingsSchema.Type;
			readonly enabled: boolean;
	  }
	| {
			readonly action: "window-mode";
			readonly mode: WindowModeSchema.Type;
	  }
	| {
			readonly action: "exit";
			readonly runFx: Effect.Effect<void, unknown, never>;
	  }
	| {
			/** An application's own preference write, run in the Settings command order. */
			readonly action: "preference";
			/** A failure reports `<label> update failed`. */
			readonly label: string;
			/** Success reports `<label> saved.`; otherwise the control itself shows the change. */
			readonly saved: boolean;
			readonly runFx: (get: Atom.AtomContext) => Effect.Effect<unknown, unknown>;
	  };
