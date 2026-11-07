import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export class ProductionLineNotFoundError extends Data.TaggedError("ProductionLineNotFoundError")<{
	readonly itemId: IdSchema.Type;
	readonly productionUid: IdSchema.Type;
}> {}
