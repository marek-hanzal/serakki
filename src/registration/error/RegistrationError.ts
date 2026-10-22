import { Data } from "effect";

export class RegistrationError extends Data.TaggedError("RegistrationError")<{
	readonly reason: "session" | "unavailable" | "exists" | "overcrowded";
}> {}
