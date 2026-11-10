import { Data } from "effect";

/** The selected interaction cannot settle against the admitted participants. */
export class InteractionUnavailableError extends Data.TaggedError("InteractionUnavailableError") {}
