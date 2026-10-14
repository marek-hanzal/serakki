import { FileSystem } from "effect";
import { Effect } from "effect";
import { join } from "node:path";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";
import { readFilesystemPreferenceFx } from "~/application-settings/filesystem/fx/readFilesystemPreferenceFx";
import { writeFilesystemPreferenceFx } from "~/application-settings/filesystem/fx/writeFilesystemPreferenceFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

/** Effect-native filesystem capability for application-wide appearance preferences. */
export interface AppearancePreferences {
	readonly readAccentFx: Effect.Effect<AppearanceAccentSchema.Type, PreferenceError, never>;
	readonly writeAccentFx: (
		accent: AppearanceAccentSchema.Type,
	) => Effect.Effect<void, PreferenceError, never>;
}

export namespace createFilesystemAppearancePreferencesFx {
	export interface Props {
		readonly root: string;
		readonly fileSystem?: FileSystem.FileSystem;
	}
}

/** Creates one narrow Effect-native capability over application appearance preferences. */
export const createFilesystemAppearancePreferencesFx = Effect.fn(
	"createFilesystemAppearancePreferencesFx",
)(function* ({
	root,
	fileSystem: providedFileSystem,
}: createFilesystemAppearancePreferencesFx.Props) {
	const fileSystem = providedFileSystem ?? (yield* FileSystem.FileSystem);
	const filesystemWrite = yield* createFilesystemWriteFx().pipe(
		Effect.provideService(FileSystem.FileSystem, fileSystem),
	);
	const accentPath = join(root, "appearance.accent.json");
	const writeAccentFx = Effect.fn("FilesystemAppearancePreferences.writeAccentFx")(
		(accent: AppearanceAccentSchema.Type) =>
			writeFilesystemPreferenceFx({
				filesystemWrite,
				lock: join(root, ".appearance-accent.lock"),
				target: accentPath,
				value: accent,
				operation: "persist the appearance accent preference",
				serializeFn: (value) => JSON.stringify(AppearanceAccentSchema.parse(value)),
			}),
	);
	return {
		readAccentFx: readFilesystemPreferenceFx({
			fileSystem,
			path: accentPath,
			fallback: "rose" as const,
			operation: "read the appearance accent preference",
			parseFn: (stored) => {
				try {
					return AppearanceAccentSchema.safeParse(JSON.parse(stored)).data;
				} catch {
					return undefined;
				}
			},
		}),
		writeAccentFx,
	} satisfies AppearancePreferences;
});
