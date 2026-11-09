import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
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
				const clientId = backendRequest.clientId;
				const files = yield* Effect.gen(function* () {
					const loaded = yield* games.readFx(data.packageId, clientId);
					if (backendRequest.isClientActiveFn()) return loaded;
					yield* games.releaseResourcesFx(
						clientId,
						loaded.flatMap(({ resourceSessionId }) =>
							resourceSessionId === undefined
								? []
								: [
										resourceSessionId,
									],
						),
					);
				});
				if (files === undefined)
					throw new Error("The game resource consumer closed during acquisition.");
				return files;
			}),
			{
				settle: false,
			},
		);
	});
