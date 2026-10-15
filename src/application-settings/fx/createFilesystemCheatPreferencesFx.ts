import { FileSystem } from "effect";
import { Effect } from "effect";
import { join } from "node:path";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { readFilesystemPreferenceFx } from "~/application-settings/fx/readFilesystemPreferenceFx";
import { writeFilesystemPreferenceFx } from "~/application-settings/fx/writeFilesystemPreferenceFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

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
		const writeFx = Effect.fn("FilesystemCheatPreferences.writeFx")(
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
			readFx: readFilesystemPreferenceFx({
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
			writeFx,
		} satisfies CheatAvailabilityPreferences;
	},
);
