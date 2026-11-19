import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
export const preferencesAccentReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				return yield* (yield* AppearancePreferences).readAccentFx;
			}),
			{
				settle: false,
			},
		),
	);
