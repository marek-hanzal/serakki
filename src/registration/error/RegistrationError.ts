import { Data } from "effect";

export class RegistrationError extends Data.TaggedError("RegistrationError")<{
	readonly reason: "session" | "acceptance" | "unavailable" | "exists";
}> {}
