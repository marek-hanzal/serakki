import { Data } from "effect";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import type { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";

/** A different Lock never silently overwrites a pool's still-active choice. */
export class LineSelectionLockConflictError extends Data.TaggedError(
	"LineSelectionLockConflictError",
)<{
	readonly pool: LineSelectionPool;
	readonly previous: LineSelectionLockSchema.Type;
	readonly requested: LineSelectionLockSchema.Type;
}> {}
