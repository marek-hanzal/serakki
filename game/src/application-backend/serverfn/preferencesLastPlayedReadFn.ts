import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
export const preferencesLastPlayedReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				return yield* (yield* LauncherPreferences).readLastPackageIdFx;
			}),
			{
				settle: false,
			},
		),
	);
