import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/client/service/BackendRequest";
import { runLocalBackendFn } from "~/server/runtime/runLocalBackendFn";

/** Grants the bundled tutorial pack to the requesting client; a closed client keeps no session. */
export const tutorialReadFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				const backendRequest = yield* BackendRequest;
				const pack = yield* games.readTutorialFx(backendRequest.clientId);
				if (backendRequest.isClientActiveFn()) return pack;
				yield* games.releaseResourcesFx(backendRequest.clientId, [
					pack.resourceSessionId,
				]);
				return yield* Effect.fail(
					new Error("The tutorial resource consumer closed during acquisition."),
				);
			}),
			{
				settle: false,
			},
		),
	);
