import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Unpublished Runtime result and events accumulated by one gameplay operation. */
export interface RuntimeEventResult {
	readonly events: readonly GameEventSchema.Type[];
	readonly runtime: RuntimeSchema.Type;
}
