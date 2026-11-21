import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { PreferencesPatchSchema } from "~/application-settings/schema/PreferencesPatchSchema";

export const preferencesWriteFn = createServerFn({
	method: "POST",
})
	.validator(PreferencesPatchSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			context.localRequest.local.preferences.updateFx(data).pipe(Effect.as(null)),
			{
				settle: true,
			},
		),
	);
