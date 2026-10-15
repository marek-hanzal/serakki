import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { z } from "zod";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { LastPackageIdSchema } from "~/installed-game/schema/LastPackageIdSchema";

export interface PreferenceApiEnvironment {
	readonly Variables: {
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
		readonly appearancePreferences: AppearancePreferences;
		readonly cheatPreferences: CheatAvailabilityPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly launcherPreferences: LauncherPreferences;
	};
}

export const PreferenceApi = new Hono<PreferenceApiEnvironment>()
	.post("/preferences/accent/read", async (context) =>
		context.json(
			await context.get("runPromiseFn")(context.get("appearancePreferences").readAccentFx),
		),
	)
	.post(
		"/preferences/accent/write",
		zValidator(
			"json",
			z
				.object({
					accent: AppearanceAccentSchema,
				})
				.strict(),
		),
		async (context) => {
			await context.get("runPromiseFn")(
				context
					.get("appearancePreferences")
					.writeAccentFx(context.req.valid("json").accent),
			);
			return context.json(null);
		},
	)
	.post("/preferences/cheats/read", async (context) =>
		context.json(await context.get("runPromiseFn")(context.get("cheatPreferences").readFx)),
	)
	.post(
		"/preferences/cheats/write",
		zValidator(
			"json",
			z
				.object({
					available: CheatAvailabilitySchema,
				})
				.strict(),
		),
		async (context) => {
			await context.get("runPromiseFn")(
				context.get("cheatPreferences").writeFx(context.req.valid("json").available),
			);
			return context.json(null);
		},
	)
	.post("/preferences/sound/read", async (context) =>
		context.json(await context.get("runPromiseFn")(context.get("soundPreferences").readFx)),
	)
	.post(
		"/preferences/sound/write",
		zValidator(
			"json",
			z
				.object({
					channel: SoundChannelSchema,
					volume: SoundVolumeSchema,
				})
				.strict(),
		),
		async (context) => {
			const { channel, volume } = context.req.valid("json");
			await context.get("runPromiseFn")(
				context.get("soundPreferences").writeVolumeFx(channel, volume),
			);
			return context.json(null);
		},
	)
	.post("/preferences/last-played/read", async (context) =>
		context.json(
			await context.get("runPromiseFn")(
				context.get("launcherPreferences").readLastPackageIdFx,
			),
		),
	)
	.post(
		"/preferences/last-played/write",
		zValidator(
			"json",
			z
				.object({
					packageId: LastPackageIdSchema,
				})
				.strict(),
		),
		async (context) => {
			await context.get("runPromiseFn")(
				context
					.get("launcherPreferences")
					.writeLastPackageIdFx(context.req.valid("json").packageId),
			);
			return context.json(null);
		},
	);
