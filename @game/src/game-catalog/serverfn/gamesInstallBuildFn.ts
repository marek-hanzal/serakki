import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
export const gamesInstallBuildFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				packageId: OpaqueIdSchema,
				expectedRevision: z.number().int().nonnegative(),
				contentHash: z.string().regex(/^[a-f0-9]{64}$/),
			})
			.strict(),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				const studio = (yield* LocalBackend).projectBackend.ownership;
				if (studio.type !== "ready") throw new Error(studio.message);
				const request = data;
				return yield* studio.repository.withProjectBuildPathFx(
					{
						projectId: request.packageId,
						expectedRevision: request.expectedRevision,
						contentHash: request.contentHash,
						requireCurrentProject: true,
					},
					games.importFx,
				);
			}),
			{
				settle: true,
			},
		),
	);
