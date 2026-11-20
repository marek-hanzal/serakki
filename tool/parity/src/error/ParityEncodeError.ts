import { Data } from "effect";

/**
 * The candidate's generated codec cannot express a request, so the engine never
 * receives it; the product reports such a request as a malformed message.
 */
export class ParityEncodeError extends Data.TaggedError("ParityEncodeError")<{
	readonly message: string;
}> {}
