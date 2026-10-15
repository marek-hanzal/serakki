import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { z } from "zod";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { PreferenceError } from "~/application-settings/error/PreferenceError";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { LastPackageIdSchema } from "~/installed-game/schema/LastPackageIdSchema";

/** Independent scalar rows preserve partial preference writes across concurrent browser products. */
export const createPostgresPreferencesFx = Effect.fn("createPostgresPreferencesFx")(function* (
	database: Kysely<Database>,
) {
	const readFx = <Schema extends z.ZodType>(
		key: string,
		schema: Schema,
		fallback: z.output<Schema>,
	) =>
		Effect.tryPromise(async () => {
			const row = await database
				.selectFrom("preference")
				.select("value")
				.where("id", "=", key)
				.executeTakeFirst();
			return row === undefined ? fallback : schema.parse(JSON.parse(row.value));
		}).pipe(
			Effect.mapError(
				(cause) =>
					new PreferenceError({
						operation: `read ${key}`,
						cause,
					}),
			),
		);
	const writeFx = <Schema extends z.ZodType>(
		key: string,
		schema: Schema,
		value: z.output<Schema>,
	) =>
		Effect.tryPromise(async () => {
			const encoded = JSON.stringify(schema.parse(value));
			await database
				.insertInto("preference")
				.values({
					id: key,
					value: encoded,
				})
				.onConflict((conflict) =>
					conflict.column("id").doUpdateSet({
						value: encoded,
					}),
				)
				.execute();
		}).pipe(
			Effect.mapError(
				(cause) =>
					new PreferenceError({
						operation: `write ${key}`,
						cause,
					}),
			),
		);
	return {
		appearancePreferences: {
			readAccentFx: readFx("accent", AppearanceAccentSchema, "rose"),
			writeAccentFx: (accent) => writeFx("accent", AppearanceAccentSchema, accent),
		},
		cheatPreferences: {
			readFx: readFx("cheats", CheatAvailabilitySchema, false),
			writeFx: (available) => writeFx("cheats", CheatAvailabilitySchema, available),
		},
		soundPreferences: {
			readFx: Effect.all({
				master: readFx("sound.master", SoundVolumeSchema, defaultSoundSettings.master),
				music: readFx("sound.music", SoundVolumeSchema, defaultSoundSettings.music),
				sfx: readFx("sound.sfx", SoundVolumeSchema, defaultSoundSettings.sfx),
			}),
			writeVolumeFx: (channel, volume) =>
				writeFx(`sound.${channel}`, SoundVolumeSchema, volume),
		},
		launcherPreferences: {
			readLastPackageIdFx: readFx("last-played", LastPackageIdSchema.nullable(), null),
			writeLastPackageIdFx: (packageId) =>
				writeFx("last-played", LastPackageIdSchema, packageId),
		},
	} satisfies {
		readonly appearancePreferences: AppearancePreferences;
		readonly cheatPreferences: CheatAvailabilityPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly launcherPreferences: LauncherPreferences;
	};
});
