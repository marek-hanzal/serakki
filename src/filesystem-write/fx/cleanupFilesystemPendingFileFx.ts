import { Cause, Effect, type FileSystem, Result } from "effect";
import { isMatching } from "ts-pattern";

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
					if (
						isMatching(
							[
								{
									_tag: "Fail",
								},
							],
							cause.reasons,
						)
					)
						return Effect.void;
					const error = Cause.findError(cause);
					return Result.isFailure(error)
						? Effect.failCause(error.failure)
						: Effect.die(cause);
				}),
			),
);
