import { createServerFn } from "@tanstack/react-start";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/server/runtime/runLocalBackendFn";

export const preferencesReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(context.localRequest, context.localRequest.local.preferences.readFx, {
			settle: false,
		}),
	);
