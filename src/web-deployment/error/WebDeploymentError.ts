import { Data } from "effect";

export class WebDeploymentError extends Data.TaggedError("WebDeploymentError")<{
	readonly message: string;
	readonly retryable?: boolean;
	readonly retryAfter?: string;
}> {}
