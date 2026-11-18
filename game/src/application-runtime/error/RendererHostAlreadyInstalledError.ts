import { Data } from "effect";

/** A process may never replace dependencies beneath already captured callbacks or fibers. */
export class RendererHostAlreadyInstalledError extends Data.TaggedError(
	"RendererHostAlreadyInstalledError",
)<{}> {
	override get message(): string {
		return "Serakki renderer host has already been installed.";
	}
}
