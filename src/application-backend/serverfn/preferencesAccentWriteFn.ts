import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { Effect } from "effect";
import { z } from "zod";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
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
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* AppearancePreferences).writeAccentFx(data.accent);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
