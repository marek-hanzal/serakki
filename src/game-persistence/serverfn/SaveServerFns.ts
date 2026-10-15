import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
const SaveKeySchema = z.strictObject({
	packageId: IdSchema,
});
const SaveReadSchema = SaveKeySchema.extend({
	slot: GameSaveSlotSchema.optional(),
});
const SaveWriteSchema = SaveKeySchema.extend({
	slot: z
		.enum([
			"current",
			"manual",
		])
		.optional(),
	bytes: z.instanceof(Uint8Array),
});
const SaveRestoreSchema = SaveKeySchema.extend({
	bytes: z.instanceof(Uint8Array),
});
export const savesReadFn = createServerFn({
	method: "POST",
})
	.validator(SaveReadSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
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
export const savesWriteFn = createServerFn({
	method: "POST",
})
	.validator(SaveWriteSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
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
export const savesRestoreFn = createServerFn({
	method: "POST",
})
	.validator(SaveRestoreSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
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
export const savesListFn = createServerFn({
	method: "POST",
})
	.validator(SaveKeySchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const saves = yield* GameSaveStorage;
				return yield* saves.listFx(data);
			}),
		),
	);
export const savesClearFn = createServerFn({
	method: "POST",
})
	.validator(SaveKeySchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const saves = yield* GameSaveStorage;
				yield* saves.clearFx(data);
			}),
			{
				settle: true,
			},
		),
	);
