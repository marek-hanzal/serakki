import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";

export const preferencesSimpleModeWriteFn = createServerFn({
	method: "POST",
})
	.validator(z.boolean())
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* SimpleModePreferences).writeFx(data);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
