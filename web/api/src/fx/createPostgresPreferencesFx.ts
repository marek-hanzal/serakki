import { Effect } from "effect";
import type { Pool } from "pg";
import type { z } from "zod";
import type { PreferenceApiEnvironment } from "~/application-backend/http/PreferenceApi";
import { PreferenceError } from "~/application-settings/error/PreferenceError";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { LastPackageIdSchema } from "~/installed-game/schema/LastPackageIdSchema";

/** Independent scalar rows preserve partial preference writes across concurrent browser products. */
export const createPostgresPreferencesFx = Effect.fn("createPostgresPreferencesFx")(function* (
	pool: Pool,
) {
	const readFx = <Schema extends z.ZodType>(
		key: string,
		schema: Schema,
		fallback: z.output<Schema>,
	) =>
		Effect.tryPromise(async () => {
			const result = await pool.query<{
				value: string;
			}>("SELECT value FROM serakki_preferences WHERE key = $1", [
				key,
			]);
			return result.rows[0] === undefined
				? fallback
				: schema.parse(JSON.parse(result.rows[0].value));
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
			await pool.query(
				"INSERT INTO serakki_preferences (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
				[
					key,
					JSON.stringify(schema.parse(value)),
				],
			);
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
			readAvailableFx: readFx("cheats", CheatAvailabilitySchema, false),
			writeAvailableFx: (available) => writeFx("cheats", CheatAvailabilitySchema, available),
		},
		soundPreferences: {
			readFx: Effect.all({
				master: readFx("sound.master", SoundVolumeSchema, defaultSoundSettings.master),
				music: readFx("sound.music", SoundVolumeSchema, defaultSoundSettings.music),
				sfx: readFx("sound.sfx", SoundVolumeSchema, defaultSoundSettings.sfx),
			}),
			writeFx: (channel, volume) => writeFx(`sound.${channel}`, SoundVolumeSchema, volume),
		},
		launcherPreferences: {
			readLastPackageIdFx: readFx("last-played", LastPackageIdSchema.nullable(), null),
			writeLastPackageIdFx: (packageId) =>
				writeFx("last-played", LastPackageIdSchema, packageId),
		},
	} satisfies Pick<
		PreferenceApiEnvironment["Variables"],
		"appearancePreferences" | "cheatPreferences" | "soundPreferences" | "launcherPreferences"
	>;
});
