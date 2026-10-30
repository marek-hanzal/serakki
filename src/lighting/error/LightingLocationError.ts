import { Data } from "effect";
export class LightingLocationError extends Data.TaggedError("LightingLocationError")<{
	readonly space: number;
	readonly x: number;
	readonly y: number;
}> {}
