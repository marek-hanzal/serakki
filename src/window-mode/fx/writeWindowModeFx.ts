import { Effect } from "effect";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";

/** Serializes preference writes through the host; native application is best effort. */
export const writeWindowModeFx = Effect.fn("writeWindowModeFx")((mode: WindowModeSchema.Type) =>
	WindowModePreferences.pipe(Effect.flatMap((preferences) => preferences.writeFx(mode))),
);
