import { Data } from "effect";

export class PlatformIdentityError extends Data.TaggedError("PlatformIdentityError")<{
	readonly cause: unknown;
}> {}
