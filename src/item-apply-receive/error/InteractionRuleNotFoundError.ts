import { Data } from "effect";

/** Neither the source Apply selectors nor target Receive selectors match the opposite definition. */
export class InteractionRuleNotFoundError extends Data.TaggedError(
	"InteractionRuleNotFoundError",
) {}
