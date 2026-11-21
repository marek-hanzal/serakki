import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";

export const preferencesCursorSizeReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				return yield* (yield* CursorSizePreferences).readFx;
			}),
			{
				settle: false,
			},
		),
	);
