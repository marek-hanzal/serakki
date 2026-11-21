import { createServerFn } from "@tanstack/react-start";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { runLocalRequestFn } from "~/server/runtime/runLocalRequestFn";

/** Reads the requesting application's whole preferences snapshot. */
export const preferencesReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalRequestFn(context.localRequest, context.localRequest.local.preferences.readFx, {
			settle: false,
		}),
	);
