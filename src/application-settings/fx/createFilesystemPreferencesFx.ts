import { Effect, FileSystem } from "effect";
import { join } from "node:path";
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
			Effect.catchIf(
				(cause) => cause.reason._tag === "NotFound",
				() => Effect.succeed(null),
			),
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
							.pipe(Effect.ignore),
					),
				),
			),
	});
});
