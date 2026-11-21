import { Data } from "effect";
export class RendererGraphicsUnavailableError extends Data.TaggedError(
	"RendererGraphicsUnavailableError",
) {}
