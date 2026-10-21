import { Effect, FileSystem, Option } from "effect";
import { join } from "node:path";
import { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";
import { failPreferenceFx } from "~/application-settings/fx/failPreferenceFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

const encoder = new TextEncoder();

/** Effect-native filesystem capability for the global native window mode. */
export interface WindowPreferences {
	readonly readModeFx: Effect.Effect<WindowModeSchema.Type, PreferenceError, never>;
	readonly writeModeFx: (
		mode: WindowModeSchema.Type,
	) => Effect.Effect<void, PreferenceError, never>;
}

export namespace createFilesystemWindowPreferencesFx {
	export interface Props {
		readonly root: string;
		readonly fileSystem?: FileSystem.FileSystem;
	}
}

/** Creates the one persisted global window-mode capability. */
export const createFilesystemWindowPreferencesFx = Effect.fn("createFilesystemWindowPreferencesFx")(
	function* ({
		root,
		fileSystem: providedFileSystem,
	}: createFilesystemWindowPreferencesFx.Props) {
		const fileSystem = providedFileSystem ?? (yield* FileSystem.FileSystem);
		const path = join(root, "window.mode.json");
		const filesystemWrite = yield* createFilesystemWriteFx().pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
		);
		const writeModeFx = Effect.fn("FilesystemWindowPreferences.writeModeFx")(
			(mode: WindowModeSchema.Type) =>
				Effect.try({
					try: () => JSON.stringify(WindowModeSchema.parse(mode)),
					catch: (cause) => cause,
				}).pipe(
					Effect.flatMap((serialized) =>
						filesystemWrite.replaceFileFx({
							lock: join(root, ".window-mode.lock"),
							target: path,
							bytes: encoder.encode(serialized),
						}),
					),
					Effect.catchCause((cause) =>
						failPreferenceFx("persist the window mode preference", cause),
					),
				),
		);

		return {
			readModeFx: fileSystem.readFileString(path).pipe(
				Effect.map((stored) => {
					try {
						return WindowModeSchema.safeParse(JSON.parse(stored)).data ?? "default";
					} catch {
						return "default" as const;
					}
				}),
				Effect.catchCause((cause) => {
					const failure = readExactCauseFailureFn(cause);
					return Option.isSome(failure) && failure.value.reason._tag === "NotFound"
						? Effect.succeed("default" as const)
						: failPreferenceFx("read the window mode preference", cause);
				}),
			),
			writeModeFx,
		} satisfies WindowPreferences;
	},
);
