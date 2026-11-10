import { Data } from "effect";

/** A gameplay interaction requires two distinct runtime item identities. */
export class InteractionSameItemError extends Data.TaggedError("InteractionSameItemError") {}
