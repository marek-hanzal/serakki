import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~studio/server/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
import { CursorSizePreferences } from "~studio/settings/service/CursorSizePreferences";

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
