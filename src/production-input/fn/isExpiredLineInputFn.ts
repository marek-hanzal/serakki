import type { InputRuntimeItemSchema } from "~/game-runtime/schema/InputRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Expired buffered roots block a start until terminal settlement releases their slot. */
export const isExpiredLineInputFn = (
	item: RuntimeItemSchema.Type,
): item is InputRuntimeItemSchema.Type =>
	item.location.scope === "input" && item.schedule?.remainingDurationMs === 0;
