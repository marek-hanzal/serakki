import { Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/**
 * Command Atoms borrow the existing process Context; they never rebuild its Layers.
 * Atom owns command cancellation and supplies the current registry and command Scope.
 * The process root is resolved lazily, rather than while feature modules are imported.
 */
export const RendererCommandRuntime = Atom.runtime(
	Layer.effectContext(RendererRuntime.contextEffect),
);
