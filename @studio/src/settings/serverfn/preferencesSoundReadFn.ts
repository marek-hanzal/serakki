import { localApplicationMiddleware } from "~studio/server/middleware/localApplicationMiddleware";
import { SoundPreferences } from "~studio/settings/service/SoundPreferences";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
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
