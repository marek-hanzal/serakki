import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";
import { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";

export const preferencesGraphicsWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z.strictObject({
			setting: GraphicsSettingsSchema.keyof(),
			enabled: z.boolean(),
		}),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* GraphicsPreferences).writeFx(data.setting, data.enabled);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
