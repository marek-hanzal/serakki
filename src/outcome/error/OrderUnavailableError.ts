import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** No exact live candidate accepted this one queue intent. The caller owns retry policy. */
export class OrderUnavailableError extends Data.TaggedError("OrderUnavailableError")<{
	readonly productionUid: IdSchema.Type;
}> {}
