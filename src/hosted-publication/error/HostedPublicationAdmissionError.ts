import { Data } from "effect";

export class HostedPublicationAdmissionError extends Data.TaggedError(
	"HostedPublicationAdmissionError",
)<{
	readonly reason: "candidate-mismatch" | "receipt-unavailable";
	readonly message: string;
	readonly cause?: unknown;
}> {}
