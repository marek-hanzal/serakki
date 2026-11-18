import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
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
				yield* (yield* LauncherPreferences).writeLastPackageIdFx(data.packageId);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
