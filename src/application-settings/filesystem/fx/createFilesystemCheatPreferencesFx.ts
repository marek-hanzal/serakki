import { FileSystem } from "effect";
import { Effect } from "effect";
import { join } from "node:path";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";
import { readFilesystemPreferenceFx } from "~/application-settings/filesystem/fx/readFilesystemPreferenceFx";
import { writeFilesystemPreferenceFx } from "~/application-settings/filesystem/fx/writeFilesystemPreferenceFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

/** Effect-native filesystem capability for application-wide cheat-tool availability. */
export interface CheatPreferences {
	readonly readAvailableFx: Effect.Effect<CheatAvailabilitySchema.Type, PreferenceError, never>;
	readonly writeAvailableFx: (
		available: CheatAvailabilitySchema.Type,
	) => Effect.Effect<void, PreferenceError, never>;
}

export namespace createFilesystemCheatPreferencesFx {
	export interface Props {
		readonly root: string;
		readonly fileSystem?: FileSystem.FileSystem;
	}
}

/** Creates one narrow Effect-native capability over application-wide cheat preferences. */
export const createFilesystemCheatPreferencesFx = Effect.fn("createFilesystemCheatPreferencesFx")(
	function* ({ root, fileSystem: providedFileSystem }: createFilesystemCheatPreferencesFx.Props) {
		const fileSystem = providedFileSystem ?? (yield* FileSystem.FileSystem);
		const currentPath = join(root, "cheats.available.json");
		const filesystemWrite = yield* createFilesystemWriteFx().pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
		);
		const writeAvailableFx = Effect.fn("FilesystemCheatPreferences.writeAvailableFx")(
			(available: CheatAvailabilitySchema.Type) =>
				writeFilesystemPreferenceFx({
					filesystemWrite,
					lock: join(root, ".cheats-available.lock"),
					target: currentPath,
					value: available,
					operation: "persist the cheat availability preference",
					serializeFn: (value) => JSON.stringify(CheatAvailabilitySchema.parse(value)),
				}),
		);
		return {
			readAvailableFx: readFilesystemPreferenceFx({
				fileSystem,
				path: currentPath,
				fallback: false,
				operation: "read the cheat availability preference",
				parseFn: (stored) => {
					try {
						return CheatAvailabilitySchema.safeParse(JSON.parse(stored)).data;
					} catch {
						return undefined;
					}
				},
			}),
			writeAvailableFx,
		} satisfies CheatPreferences;
	},
);
