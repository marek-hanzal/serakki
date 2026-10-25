import { Data } from "effect";

export class DesktopDownloadUnavailableError extends Data.TaggedError(
	"DesktopDownloadUnavailableError",
)<{
	readonly message: string;
}> {}
