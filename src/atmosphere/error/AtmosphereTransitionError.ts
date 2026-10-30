import { Data } from "effect";

export class AtmosphereTransitionError extends Data.TaggedError("AtmosphereTransitionError")<{
	readonly reason: "missing-atmosphere" | "transition-active" | "missing-space";
	readonly space: string;
	readonly atmosphereUid: string;
}> {}
