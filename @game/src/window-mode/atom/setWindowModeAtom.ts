import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";

/** Requests one mode and lets Electron main publish it once stored. */
export const setWindowModeAtom = RendererCommandRuntime.fn(
	(nextMode: WindowModeSchema.Type) =>
		Effect.gen(function* () {
			if ((yield* Atom.get(WindowModeAtom)) === nextMode) {
				return;
			}
			// Serializes requests through the host; native application is best effort.
			yield* (yield* NativeWindowMode).writeFx(nextMode);
		}),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
