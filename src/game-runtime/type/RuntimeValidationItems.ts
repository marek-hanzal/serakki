import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Fresh preparation for one exact validation candidate; never retained across commits. */
export interface RuntimeValidationItems {
	readonly runtime: RuntimeSchema.Type;
	/** First occurrence, including malformed duplicate identities; absent when no check needs owners. */
	readonly byId?: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type>;
	readonly inputs: readonly RuntimeItemSchema.Type[];
	readonly outboundDeliveries: readonly RuntimeItemSchema.Type[];
	readonly materials: readonly RuntimeItemSchema.Type[];
}
