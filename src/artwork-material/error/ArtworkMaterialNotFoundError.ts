import { Data } from "effect";

export class ArtworkMaterialNotFoundError extends Data.TaggedError("ArtworkMaterialNotFoundError")<{
	readonly materialUid: string;
}> {}
