import { Context, type Effect } from "effect";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";

/** A host owns lazy image acquisition; callers borrow the module and own fresh instances. */
export interface EngineImage {
	readonly loadFx: Effect.Effect<EngineBinding, unknown>;
}

export const EngineImage = Context.Service<EngineImage>("EngineImage");
