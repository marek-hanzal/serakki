import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { z } from "zod";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";

const SaveWriteSchema = SaveKeySchema.extend({
	slot: z
		.enum([
			"current",
			"manual",
		])
		.optional(),
	bytes: z.instanceof(Uint8Array),
});

export const savesWriteFn = createServerFn({
	method: "POST",
})
	.validator(SaveWriteSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const saves = yield* GameSaveStorage;
				yield* saves.writeFx(
					{
						packageId: data.packageId,
					},
					data.bytes,
					data.slot,
				);
			}),
			{
				settle: true,
			},
		),
	);
