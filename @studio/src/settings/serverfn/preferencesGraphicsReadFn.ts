import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~studio/server/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
import { GraphicsPreferences } from "~studio/settings/service/GraphicsPreferences";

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
