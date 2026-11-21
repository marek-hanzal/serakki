import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { Effect } from "effect";
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
export const preferencesLastPlayedWriteFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				packageId: OpaqueIdSchema,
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
				yield* (yield* LastPlayedPackage).writeFx(data.packageId);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
