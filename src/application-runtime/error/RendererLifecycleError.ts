import { Data } from "effect";

type RendererLifecycleOperation =
	| "request-close"
	| "wait-until-visible"
	| "subscribe-system-pause"
	| "subscribe-simulation-pause"
	| "subscribe-close-failures";

export class RendererLifecycleError extends Data.TaggedError("RendererLifecycleError")<{
	readonly operation: RendererLifecycleOperation;
	readonly cause: unknown;
}> {
	override get message(): string {
		const causeMessage = this.cause instanceof Error ? this.cause.message : String(this.cause);
		return `Renderer lifecycle failed during ${this.operation}: ${causeMessage}`;
	}
}
