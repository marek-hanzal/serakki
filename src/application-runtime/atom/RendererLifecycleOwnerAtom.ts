import * as Atom from "effect/reactivity/Atom";

import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** The renderer process owns exactly one composed Electron lifecycle capability. */
export const RendererLifecycleOwnerAtom = Atom.make<RendererLifecycle | undefined>(undefined).pipe(
	Atom.keepAlive,
);
