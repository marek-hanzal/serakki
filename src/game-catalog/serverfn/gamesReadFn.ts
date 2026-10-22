import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runApplicationBackendFn } from "~/application-backend/runtime/runApplicationBackendFn";
import { GameIdentitySchema } from "~/game-catalog/schema/GameIdentitySchema";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { recordUserDownloadFx } from "~/user-download/fx/recordUserDownloadFx";
export const gamesReadFn = createServerFn({
	method: "POST",
})
	.validator(GameIdentitySchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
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
				const admitted = context.applicationRequest;
				if (admitted.type === "cloud" && files.length > 0) {
					// Record admitted content acquisition, never catalog browsing or an untrusted URL.
					yield* recordUserDownloadFx({
						database: admitted.cloud.database,
						user: admitted.session.user.id,
						url: new URL(
							`/my/game/${encodeURIComponent(encodeRouteIdFn(data.packageId))}/board`,
							admitted.cloud.origin,
						).href,
					});
				}
				return files;
			}),
			{
				settle: false,
			},
		),
	);
