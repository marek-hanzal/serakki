import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";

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
