import { Data } from "effect";

export class SerapackStorageError extends Data.TaggedError("SerapackStorageError")<{
	readonly operation:
		| "install"
		| "select-import-file"
		| "list"
		| "open-user-directory"
		| "read"
		| "remove"
		| "release-installations";
	readonly cause: unknown;
}> {}
