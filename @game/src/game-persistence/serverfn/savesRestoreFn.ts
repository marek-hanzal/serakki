import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { z } from "zod";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";

const SaveRestoreSchema = SaveKeySchema.extend({
	bytes: z.instanceof(Uint8Array),
});

export const savesRestoreFn = createServerFn({
	method: "POST",
})
	.validator(SaveRestoreSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const saves = yield* GameSaveStorage;
				yield* saves.restoreFx(
					{
						packageId: data.packageId,
					},
					data.bytes,
				);
			}),
			{
				settle: true,
			},
		),
	);
