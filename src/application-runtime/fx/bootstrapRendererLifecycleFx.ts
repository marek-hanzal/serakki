import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";

/** Adapts and publishes the renderer process's one native lifecycle capability. */
export const bootstrapRendererLifecycleFx = Effect.fn("bootstrapRendererLifecycleFx")(function* (
	lifecycleApi: Pick<
		SerakkiElectronApi.Api["lifecycle"],
		"forceCloseFn" | "requestCloseFn" | "waitUntilVisibleFn" | "onCloseFailedFn"
	>,
) {
	const lifecycle = yield* createRendererLifecycleFx(lifecycleApi);
	yield* Atom.set(RendererLifecycleOwnerAtom, lifecycle);
	return lifecycle;
});
