import { Data } from "effect";

export class RequestBodyError extends Data.TaggedError("RequestBodyError")<{
	readonly reason: "limit" | "body";
}> {
	override get message(): string {
		return this.reason === "limit"
			? "Request body is too large."
			: "Request body could not be read.";
	}
}
