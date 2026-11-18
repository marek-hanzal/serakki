import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";

export const preferencesGraphicsReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.flatMap(GraphicsPreferences, (preferences) => preferences.readFx),
			{
				settle: false,
			},
		),
	);
