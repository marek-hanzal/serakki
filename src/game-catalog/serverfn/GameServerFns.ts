import {
	applicationRequestMiddleware,
	localApplicationMiddleware,
} from "~/application-backend/middleware/applicationRequestMiddleware";
import { runLocalBackendFn } from "~/application-backend/server/runLocalBackendFn";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest, LocalBackend } from "~/application-backend/service/ApplicationBackend";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
const IdentitySchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();
export const gamesListFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				return yield* games.listFx;
			}),
			{
				settle: false,
			},
		),
	);
export const gamesReadFn = createServerFn({
	method: "POST",
})
	.validator(IdentitySchema)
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
				return files;
			}),
			{
				settle: false,
			},
		),
	);
export const gamesRegisterFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				root: z.string().min(1),
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				return yield* games.importFx(data.root);
			}),
			{
				settle: true,
			},
		),
	);
export const gamesRemoveFn = createServerFn({
	method: "POST",
})
	.validator(IdentitySchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				yield* games.removeFx(data.packageId);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
export const gamesReleaseFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				sessionIds: IdSchema.array().max(256),
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				const backendRequest = yield* BackendRequest;
				yield* games.releaseResourcesFx(backendRequest.clientId, data.sessionIds);
				return null;
			}),
			{
				settle: true,
				persistence: false,
			},
		),
	);
export const gamesInstallBuildFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				packageId: IdSchema,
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
				const editor = (yield* LocalBackend).backend.editorProjects;
				if (editor.type !== "ready") throw new Error(editor.message);
				const request = data;
				return yield* editor.repository.withProjectBuildPathFx(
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

/** Renewal re-admits the exact configured directory, without replacing the running game's manifest. */
export const gamesRenewResourcesFn = createServerFn({
	method: "POST",
})
	.validator(
		z.strictObject({
			filename: z.url(),
		}),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				if (games.renewResourceAccessFx === undefined)
					return yield* Effect.fail(new Error("Game media renewal is unavailable."));
				return yield* games.renewResourceAccessFx(data.filename);
			}),
			{
				settle: false,
			},
		),
	);
