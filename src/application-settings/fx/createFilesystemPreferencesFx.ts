import { Cause, Effect, FileSystem, Option, Result } from "effect";
import { join } from "node:path";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

/** The desktop process owns game/preferences.json; native window state stays separate. */
export const createFilesystemPreferencesFx = Effect.fn("createFilesystemPreferencesFx")(function* ({
	root,
}: {
	readonly root: string;
}) {
	const fileSystem = yield* FileSystem.FileSystem;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const target = join(root, "preferences.json");
	const pending = `${target}.pending`;
	const lock = join(root, ".preferences.lock");
	return yield* createPreferencesFx({
		readFx: fileSystem.readFile(target).pipe(
			Effect.catchCause((cause) => {
				const failure = readExactCauseFailureFn(cause);
				if (Option.isSome(failure))
					return failure.value.reason._tag === "NotFound"
						? Effect.succeed(null)
						: Effect.failCause(cause);
				const error = Cause.findError(cause);
				// A mixed read must bypass the preference owner's ordinary typed-error mapping.
				return Result.isFailure(error)
					? Effect.failCause(error.failure)
					: Effect.die(cause);
			}),
		),
		writeFx: (bytes) =>
			filesystemWrite.withLockFx(
				lock,
				Effect.gen(function* () {
					yield* filesystemWrite.replaceFileFx({
						lock,
						target: pending,
						bytes,
					});
					yield* fileSystem.rename(pending, target);
				}).pipe(
					Effect.ensuring(
						fileSystem
							.remove(pending, {
								force: true,
							})
							.pipe(
								Effect.catchCause((cause) => {
									if (Option.isSome(readExactCauseFailureFn(cause)))
										return Effect.void;
									const error = Cause.findError(cause);
									// Best-effort cleanup may ignore one rejection, never its fatal siblings.
									return Result.isFailure(error)
										? Effect.failCause(error.failure)
										: Effect.die(cause);
								}),
							),
					),
				),
			),
	});
});
