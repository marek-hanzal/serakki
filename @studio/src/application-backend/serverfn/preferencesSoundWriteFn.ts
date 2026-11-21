import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { SoundPreferences } from "~studio/application-settings/service/SoundPreferences";
import { Effect } from "effect";
import { z } from "zod";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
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
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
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
