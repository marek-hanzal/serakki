import { Effect, Semaphore } from "effect";
import type { z } from "zod";
import { PreferenceError } from "~/application-settings/error/PreferenceError";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";

const root = "game/preferences/";
const maxPreferenceBytes = 16 * 1_024;

/** Each desktop scalar file is independently readable and writable in the remote filesystem. */
export const createRemotePreferencesFx = Effect.fn("createRemotePreferencesFx")(function* ({
	fileSystem,
}: createRemotePreferencesFx.Props) {
	const writes = yield* Semaphore.make(1);
	const readFx = <Schema extends z.ZodType>(
		name: string,
		schema: Schema,
		fallback: z.output<Schema>,
	) =>
		fileSystem.readFx(`${root}${name}`).pipe(
			Effect.flatMap((bytes) => {
				if (bytes === null) return Effect.succeed(fallback);
				if (bytes.byteLength > maxPreferenceBytes)
					return Effect.fail(new Error("Stored preference exceeds its byte limit."));
				return Effect.try(() =>
					schema.parse(JSON.parse(new TextDecoder().decode(bytes))),
				).pipe(Effect.catch(() => Effect.succeed(fallback)));
			}),
			Effect.mapError(
				(cause) =>
					new PreferenceError({
						operation: `read ${name}`,
						cause,
					}),
			),
		);
	const writeFx = <Schema extends z.ZodType>(
		name: string,
		schema: Schema,
		value: z.output<Schema>,
	) =>
		Effect.gen(function* () {
			const bytes = yield* Effect.try(() =>
				new TextEncoder().encode(JSON.stringify(schema.parse(value))),
			);
			if (bytes.byteLength > maxPreferenceBytes)
				return yield* Effect.fail(new Error("Preference exceeds its byte limit."));
			// An admitted scalar upload settles before the next write, including control unmounts.
			yield* writes.withPermits(1)(
				Effect.uninterruptible(
					fileSystem.writeFx(`${root}${name}`, bytes, "application/json"),
				),
			);
		}).pipe(
			Effect.mapError(
				(cause) =>
					new PreferenceError({
						operation: `write ${name}`,
						cause,
					}),
			),
		);
	return {
		appearancePreferences: {
			readAccentFx: readFx("appearance.accent.json", AppearanceAccentSchema, "rose"),
			writeAccentFx: (accent) =>
				writeFx("appearance.accent.json", AppearanceAccentSchema, accent),
		},
		cheatPreferences: {
			readFx: readFx("cheats.available.json", CheatAvailabilitySchema, false),
			writeFx: (available) =>
				writeFx("cheats.available.json", CheatAvailabilitySchema, available),
		},
		soundPreferences: {
			readFx: Effect.all({
				master: readFx("sound.master.json", SoundVolumeSchema, defaultSoundSettings.master),
				music: readFx("sound.music.json", SoundVolumeSchema, defaultSoundSettings.music),
				sfx: readFx("sound.sfx.json", SoundVolumeSchema, defaultSoundSettings.sfx),
			}),
			writeVolumeFx: (channel, volume) =>
				Effect.try(() => SoundChannelSchema.parse(channel)).pipe(
					Effect.mapError(
						(cause) =>
							new PreferenceError({
								operation: "validate sound channel",
								cause,
							}),
					),
					Effect.flatMap((parsed) =>
						writeFx(`sound.${parsed}.json`, SoundVolumeSchema, volume),
					),
				),
		},
		launcherPreferences: {
			readLastPackageIdFx: readFx("launcher.last-package.json", IdSchema.nullable(), null),
			writeLastPackageIdFx: (packageId) =>
				writeFx("launcher.last-package.json", IdSchema, packageId),
		},
	} satisfies {
		readonly appearancePreferences: AppearancePreferences;
		readonly cheatPreferences: CheatAvailabilityPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly launcherPreferences: LauncherPreferences;
	};
});

export namespace createRemotePreferencesFx {
	export interface Props {
		readonly fileSystem: RemoteFileSystem;
	}
}
