import { Data } from "effect";
export class LightingLocationError extends Data.TaggedError("LightingLocationError")<{
	readonly space: string;
	readonly x: number;
	readonly y: number;
}> {}
