import { IdSchema } from "~/game-value/schema/IdSchema";
import { Data } from "effect";

/** A command attempted one direct board operation across isolated spaces. */
export class CrossSpaceBoardOperationError extends Data.TaggedError(
	"CrossSpaceBoardOperationError",
)<{
	fromSpace: IdSchema.Type;
	toSpace: IdSchema.Type;
}> {}
