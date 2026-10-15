import { Data } from "effect";

export class PackCatalogError extends Data.TaggedError("PackCatalogError")<{
	readonly url: string;
	readonly reason: "source" | "unavailable";
	readonly message: string;
	readonly cause?: unknown;
}> {}
