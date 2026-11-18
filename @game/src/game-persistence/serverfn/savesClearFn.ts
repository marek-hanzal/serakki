import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";
export const savesClearFn = createServerFn({
	method: "POST",
})
	.validator(SaveKeySchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const saves = yield* GameSaveStorage;
				yield* saves.clearFx(data);
			}),
			{
				settle: true,
			},
		),
	);
