import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** An authored use must resolve its exact reusable Influence before application. */
export class InfluenceNotFoundError extends Data.TaggedError("InfluenceNotFoundError")<{
	readonly influenceUid: IdSchema.Type;
}> {}
