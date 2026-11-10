import { Data } from "effect";

/** An exact cheat spawn cannot claim the requested Board cell. */
export class CheatItemPositionUnavailableError extends Data.TaggedError(
	"CheatItemPositionUnavailableError",
) {}
