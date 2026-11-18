import * as Atom from "effect/reactivity/Atom";

import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** The renderer process owns the exact composed host lifecycle capability. */
export const RendererLifecycleOwnerAtom = Atom.make<RendererLifecycle | undefined>(undefined).pipe(
	Atom.keepAlive,
);
