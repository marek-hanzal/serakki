import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** Publishes the composition root's exact lifecycle capability to mounted UI. */
export const bootstrapRendererLifecycleFx = Effect.fn("bootstrapRendererLifecycleFx")(function* () {
	const lifecycle = yield* RendererLifecycle;
	yield* Atom.set(RendererLifecycleOwnerAtom, lifecycle);
	return lifecycle;
});
