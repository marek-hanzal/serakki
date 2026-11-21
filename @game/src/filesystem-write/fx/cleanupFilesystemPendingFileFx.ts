import { Effect, type FileSystem } from "effect";
import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";

/** The caller still owns the lock; only one ordinary cleanup rejection is best-effort. */
export const cleanupFilesystemPendingFileFx = Effect.fn("cleanupFilesystemPendingFileFx")(
	({
		fileSystem,
		pending,
	}: {
		readonly fileSystem: FileSystem.FileSystem;
		readonly pending: string;
	}) =>
		fileSystem
			.remove(pending, {
				force: true,
			})
			.pipe(
				Effect.catchCause((cause) => recoverExactCauseFailureFx(cause, () => Effect.void)),
			),
);
