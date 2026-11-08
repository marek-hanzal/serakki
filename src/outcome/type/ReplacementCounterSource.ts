import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** One table's successful Replace receipt; it never enters Runtime or nested plans. */
export interface ReplacementCounterSource {
	readonly source: RuntimeItemSchema.Type;
	readonly successorId: string;
}
