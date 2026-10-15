import { Data } from "effect";

export class WebDeploymentError extends Data.TaggedError("WebDeploymentError")<{
	readonly message: string;
}> {}
