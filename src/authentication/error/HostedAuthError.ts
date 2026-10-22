import { Data } from "effect";

export class HostedAuthError extends Data.TaggedError("HostedAuthError")<{
	readonly reason: "session" | "unavailable" | "overcrowded";
}> {}
