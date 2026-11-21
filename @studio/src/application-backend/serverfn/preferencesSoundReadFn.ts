import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { SoundPreferences } from "~studio/application-settings/service/SoundPreferences";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
export const preferencesSoundReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				return yield* (yield* SoundPreferences).readFx;
			}),
			{
				settle: false,
			},
		),
	);
