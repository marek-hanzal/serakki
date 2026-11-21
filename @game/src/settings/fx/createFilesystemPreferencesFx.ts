import { Effect, FileSystem } from "effect";
import type { z } from "zod";
import { join } from "node:path";
import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { cleanupFilesystemPendingFileFx } from "~/filesystem-write/fx/cleanupFilesystemPendingFileFx";

/** Each desktop process owns preferences.json below its data root; native window state stays separate. */
export const createFilesystemPreferencesFx = Effect.fn("createFilesystemPreferencesFx")(function* <
	Snapshot extends Readonly<Record<string, unknown>>,
>({ root, schema }: { readonly root: string; readonly schema: z.ZodType<Snapshot> }) {
	const fileSystem = yield* FileSystem.FileSystem;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const target = join(root, "preferences.json");
	const pending = `${target}.pending`;
	const lock = join(root, ".preferences.lock");
	return yield* createPreferencesFx({
		schema,
		readFx: fileSystem.readFile(target).pipe(
			Effect.catchCause((cause) => {
				return recoverExactCauseFailureFx(cause, (failure) =>
					failure.reason._tag === "NotFound"
						? Effect.succeed(null)
						: Effect.failCause(cause),
				);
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
						cleanupFilesystemPendingFileFx({
							fileSystem,
							pending,
						}),
					),
				),
			),
	});
});
