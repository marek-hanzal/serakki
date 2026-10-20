import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { SaveReadSchema } from "~/game-persistence/schema/SaveReadSchema";
export const savesReadFn = createServerFn({
	method: "POST",
})
	.validator(SaveReadSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const saves = yield* GameSaveStorage;
				return yield* saves.readFx(
					{
						packageId: data.packageId,
					},
					data.slot,
				);
			}),
		),
	);
