import { FileSystem } from "effect";
import { Effect } from "effect";
import { join } from "node:path";
import { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";
import { readFilesystemPreferenceFx } from "~/application-settings/filesystem/fx/readFilesystemPreferenceFx";
import { writeFilesystemPreferenceFx } from "~/application-settings/filesystem/fx/writeFilesystemPreferenceFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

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
				writeFilesystemPreferenceFx({
					filesystemWrite,
					lock: join(root, ".window-mode.lock"),
					target: path,
					value: mode,
					operation: "persist the window mode preference",
					serializeFn: (value) => JSON.stringify(WindowModeSchema.parse(value)),
				}),
		);

		return {
			readModeFx: readFilesystemPreferenceFx({
				fileSystem,
				path,
				fallback: "default" as const,
				operation: "read the window mode preference",
				parseFn: (stored) => {
					try {
						return WindowModeSchema.safeParse(JSON.parse(stored)).data;
					} catch {
						return undefined;
					}
				},
			}),
			writeModeFx,
		} satisfies WindowPreferences;
	},
);
