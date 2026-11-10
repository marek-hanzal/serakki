import { Data } from "effect";

/** No exact live candidate could start this Production now. The caller owns retry policy. */
export class OrderUnavailableError extends Data.TaggedError("OrderUnavailableError") {}
