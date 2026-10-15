import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { Effect } from "effect";
import { z } from "zod";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createServerFn } from "@tanstack/react-start";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
export const preferencesAccentReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				return yield* (yield* AppearancePreferences).readAccentFx;
			}),
			{
				settle: false,
			},
		),
	);
export const preferencesAccentWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				accent: AppearanceAccentSchema,
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				yield* (yield* AppearancePreferences).writeAccentFx(data.accent);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
export const preferencesCheatsReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				return yield* (yield* CheatAvailabilityPreferences).readFx;
			}),
			{
				settle: false,
			},
		),
	);
export const preferencesCheatsWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				available: CheatAvailabilitySchema,
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				yield* (yield* CheatAvailabilityPreferences).writeFx(data.available);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
export const preferencesSoundReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				return yield* (yield* SoundPreferences).readFx;
			}),
			{
				settle: false,
			},
		),
	);
export const preferencesSoundWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				channel: SoundChannelSchema,
				volume: SoundVolumeSchema,
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const { channel, volume } = data;
				yield* (yield* SoundPreferences).writeVolumeFx(channel, volume);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
export const preferencesLastPlayedReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				return yield* (yield* LauncherPreferences).readLastPackageIdFx;
			}),
			{
				settle: false,
			},
		),
	);
export const preferencesLastPlayedWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				packageId: IdSchema,
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				yield* (yield* LauncherPreferences).writeLastPackageIdFx(data.packageId);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
