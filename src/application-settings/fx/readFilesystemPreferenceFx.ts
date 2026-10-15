import { Effect, FileSystem } from "effect";
import { PreferenceError } from "~/application-settings/error/PreferenceError";

export namespace readFilesystemPreferenceFx {
	export interface Props<Value> {
		readonly fileSystem: FileSystem.FileSystem;
		readonly path: string;
		readonly fallback: Value;
		readonly operation: string;
		readonly parseFn: (stored: string) => Value | undefined;
	}
}

/** Reads one optional filesystem preference and recovers absent or invalid content to its default. */
export const readFilesystemPreferenceFx = Effect.fn("readFilesystemPreferenceFx")(
	<Value>({
		fileSystem,
		path,
		fallback,
		operation,
		parseFn,
	}: readFilesystemPreferenceFx.Props<Value>) =>
		fileSystem.readFileString(path).pipe(
			Effect.map((stored) => parseFn(stored) ?? fallback),
			Effect.catchIf(
				(cause) => cause.reason._tag === "NotFound",
				() => Effect.succeed(fallback),
			),
			Effect.mapError(
				(cause) =>
					new PreferenceError({
						operation,
						cause,
					}),
			),
		),
);
