import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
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
				return yield* (yield* LastPlayedPackage).readFx;
			}),
			{
				settle: false,
			},
		),
	);
