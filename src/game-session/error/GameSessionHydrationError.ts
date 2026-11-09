import { Data } from "effect";

/** The supplied State could not be hydrated against this session's game config. */
export class GameSessionHydrationError extends Data.TaggedError("GameSessionHydrationError")<{
	readonly cause: unknown;
}> {}
