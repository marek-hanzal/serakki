import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";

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
