import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Unpublished Runtime result and internal facts accumulated by one gameplay operation. */
export interface RuntimeFactResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}
