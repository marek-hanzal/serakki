import { Data } from "effect";

export class GameDirectoryStorageError extends Data.TaggedError("GameDirectoryStorageError")<{
	readonly operation:
		| "install"
		| "select-import-file"
		| "list"
		| "open-user-directory"
		| "read"
		| "remove"
		| "release-resources";
	readonly cause: unknown;
}> {}
