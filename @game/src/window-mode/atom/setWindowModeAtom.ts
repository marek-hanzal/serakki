import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";

/** Requests one mode and lets Electron publish the successfully saved preference. */
export const setWindowModeAtom = RendererCommandRuntime.fn(
	(nextMode: WindowModeSchema.Type) =>
		Effect.gen(function* () {
			if ((yield* Atom.get(WindowModeAtom)) === nextMode) {
				return;
			}
			// Serializes preference writes through the host; native application is best effort.
			yield* (yield* WindowModePreferences).writeFx(nextMode);
		}),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
