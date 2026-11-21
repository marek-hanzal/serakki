import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";
import { CursorSizeSchema } from "~/application-settings/schema/CursorSizeSchema";

export const preferencesCursorSizeWriteFn = createServerFn({
	method: "POST",
})
	.validator(CursorSizeSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* CursorSizePreferences).writeFx(data);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
