import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { Effect } from "effect";
import { z } from "zod";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
export const preferencesCheatsWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				available: CheatAvailabilitySchema,
			})
			.strict(),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* CheatAvailabilityPreferences).writeFx(data.available);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
