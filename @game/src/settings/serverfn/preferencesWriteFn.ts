import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { runLocalRequestFn } from "~/server/runtime/runLocalRequestFn";

/**
 * Carries one patch object; the requesting application's preferences owner validates it against its
 * schema. `windowMode` is refused here because Electron main's window-mode controller is its only
 * writer.
 */
export const preferencesWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z.record(z.string(), z.unknown()).refine((patch) => !Object.hasOwn(patch, "windowMode"), {
			message: "The window mode is written only by Electron main.",
		}),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalRequestFn(
			context.localRequest,
			context.localRequest.local.preferences.updateFx(data).pipe(Effect.as(null)),
			{
				settle: true,
			},
		),
	);
