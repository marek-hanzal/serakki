import { Cause, Effect, type FileSystem, Result } from "effect";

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
				Effect.catchCause((cause) => {
					if (cause.reasons.length === 1 && cause.reasons[0]._tag === "Fail")
						return Effect.void;
					const error = Cause.findError(cause);
					return Result.isFailure(error)
						? Effect.failCause(error.failure)
						: Effect.die(cause);
				}),
			),
);
