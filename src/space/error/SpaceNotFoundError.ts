import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export class SpaceNotFoundError extends Data.TaggedError("SpaceNotFoundError")<{
	readonly spaceUid?: IdSchema.Type;
	readonly space?: IdSchema.Type;
}> {}
