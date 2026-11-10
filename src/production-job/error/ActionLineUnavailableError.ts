import { Data } from "effect";

/** The exact live owner no longer exposes a sole Action recipe for a Board start action. */
export class ActionLineUnavailableError extends Data.TaggedError("ActionLineUnavailableError") {}
