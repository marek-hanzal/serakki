import { Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/**
 * Command Atoms borrow the existing process Context; they never rebuild its Layers.
 * Atom owns command cancellation and supplies the current registry and command Scope.
 * The admitted host is resolved lazily, rather than while feature modules are imported.
 * Static availability is intentionally dynamic at this boundary; an absent required
 * capability remains a failure, while optional consumers query the selected Context.
 */
export const RendererCommandRuntime = Atom.runtime(
	Layer.effectContext(RendererRuntime.contextEffect),
);
