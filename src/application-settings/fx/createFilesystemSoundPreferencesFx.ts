import { Effect, FileSystem } from "effect";
import { join } from "node:path";

import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { type SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { readFilesystemPreferenceFx } from "~/application-settings/fx/readFilesystemPreferenceFx";
import { writeFilesystemPreferenceFx } from "~/application-settings/fx/writeFilesystemPreferenceFx";

export namespace createFilesystemSoundPreferencesFx {
	export interface Props {
		readonly root: string;
		readonly fileSystem?: FileSystem.FileSystem;
	}
}

/** Creates the three scalar application sound preferences. */
export const createFilesystemSoundPreferencesFx = Effect.fn("createFilesystemSoundPreferencesFx")(
	function* ({ root, fileSystem: providedFileSystem }: createFilesystemSoundPreferencesFx.Props) {
		const fileSystem = providedFileSystem ?? (yield* FileSystem.FileSystem);
		const filesystemWrite = yield* createFilesystemWriteFx().pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
		);
		const pathFn = (channel: SoundChannelSchema.Type) => join(root, `sound.${channel}.json`);
		const readChannelFx = (channel: SoundChannelSchema.Type) =>
			readFilesystemPreferenceFx({
				fileSystem,
				path: pathFn(channel),
				fallback: defaultSoundSettings[channel],
				operation: `read the ${channel} sound preference`,
				parseFn: (stored) => {
					try {
						return SoundVolumeSchema.safeParse(JSON.parse(stored)).data;
					} catch {
						return undefined;
					}
				},
			});
		return {
			readFx: Effect.all({
				master: readChannelFx("master"),
				music: readChannelFx("music"),
				sfx: readChannelFx("sfx"),
			}),
			writeVolumeFx: Effect.fn("FilesystemSoundPreferences.writeVolumeFx")(
				(channel, volume) =>
					writeFilesystemPreferenceFx({
						filesystemWrite,
						lock: join(root, `.sound-${channel}.lock`),
						target: pathFn(channel),
						value: volume,
						operation: `persist the ${channel} sound preference`,
						serializeFn: (value) => JSON.stringify(SoundVolumeSchema.parse(value)),
					}),
			),
		} satisfies SoundPreferences;
	},
);
