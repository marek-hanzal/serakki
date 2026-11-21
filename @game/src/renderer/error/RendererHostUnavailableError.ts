import { Data } from "effect";

/** Host admission belongs to the process entrypoint, before feature execution starts. */
export class RendererHostUnavailableError extends Data.TaggedError(
	"RendererHostUnavailableError",
)<{}> {
	override get message(): string {
		return "Serakki renderer host has not been installed.";
	}
}
