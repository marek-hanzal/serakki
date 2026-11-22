import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/client/service/BackendRequest";
import { runLocalBackendFn } from "~/server/runtime/runLocalBackendFn";
import { GameIdentitySchema } from "~/game-catalog/schema/GameIdentitySchema";
export const gamesReadFn = createServerFn({
	method: "POST",
})
	.validator(GameIdentitySchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) => {
		return runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				const backendRequest = yield* BackendRequest;
				const file = yield* games.readFx(data.packageId, backendRequest.clientId);
				if (file === null || backendRequest.isClientActiveFn()) return file;
				yield* games.releaseResourcesFx(backendRequest.clientId, [
					file.resourceSessionId,
				]);
				return yield* Effect.fail(
					new Error("The game resource consumer closed during acquisition."),
				);
			}),
			{
				settle: false,
			},
		);
	});
