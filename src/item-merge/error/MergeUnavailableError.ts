import { Data } from "effect";
export class MergeUnavailableError extends Data.TaggedError("MergeUnavailableError")<{
	readonly mergeUid: string;
	readonly branch: "dragged" | "target";
	readonly reason: "no-ready-line" | "subject-changed";
}> {}
