import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { z } from "zod";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";

export interface GameApiEnvironment {
	readonly Variables: {
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
		readonly games: GameApi.Catalog;
		readonly editorProjects: EditorProjectServiceOwnership;
		readonly clientId: string;
		readonly isClientActiveFn: (clientId: string) => boolean;
	};
}

export namespace GameApi {
	export interface Catalog {
		readonly listFx: Effect.Effect<readonly GameDirectoryFileSchema.Type[], unknown>;
		readonly readFx: (
			packageId: string,
			consumerId?: string,
		) => Effect.Effect<readonly GameDirectoryStorage.InstalledFile[], unknown>;
		readonly importFx: (root: string) => Effect.Effect<GameDirectoryFileSchema.Type, unknown>;
		readonly removeFx: (packageId: string) => Effect.Effect<void, unknown>;
		readonly releaseResourcesFx: (
			consumerId: string,
			ids: readonly string[],
		) => Effect.Effect<void>;
	}
}

const IdentitySchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();

/** The catalog captures resources for the requesting client, independently of its host. */
export const GameApi = new Hono<GameApiEnvironment>()
	.post("/games/list", async (context) =>
		context.json(await context.get("runPromiseFn")(context.get("games").listFx)),
	)
	.post("/games/read", zValidator("json", IdentitySchema), async (context) => {
		const games = context.get("games");
		const clientId = context.get("clientId");
		const files = await context.get("runPromiseFn")(
			Effect.gen(function* () {
				const loaded = yield* games.readFx(context.req.valid("json").packageId, clientId);
				if (context.get("isClientActiveFn")(clientId)) return loaded;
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
			}),
		);
		if (files === undefined)
			throw new Error("The game resource consumer closed during acquisition.");
		return context.json(files);
	})
	.post(
		"/games/register",
		zValidator(
			"json",
			z
				.object({
					root: z.string().min(1),
				})
				.strict(),
		),
		async (context) =>
			context.json(
				await context.get("runPromiseFn")(
					context.get("games").importFx(context.req.valid("json").root),
				),
			),
	)
	.post("/games/remove", zValidator("json", IdentitySchema), async (context) => {
		await context.get("runPromiseFn")(
			context.get("games").removeFx(context.req.valid("json").packageId),
		);
		return context.json(null);
	})
	.post(
		"/games/release",
		zValidator(
			"json",
			z
				.object({
					sessionIds: IdSchema.array().max(256),
				})
				.strict(),
		),
		async (context) => {
			await context.get("runPromiseFn")(
				context
					.get("games")
					.releaseResourcesFx(
						context.get("clientId"),
						context.req.valid("json").sessionIds,
					),
			);
			return context.json(null);
		},
	)
	.post(
		"/games/install-build",
		zValidator(
			"json",
			z
				.object({
					packageId: IdSchema,
					expectedRevision: z.number().int().nonnegative(),
					contentHash: z.string().regex(/^[a-f0-9]{64}$/),
				})
				.strict(),
		),
		async (context) => {
			const editor = context.get("editorProjects");
			if (editor.type !== "ready") throw new Error(editor.message);
			const request = context.req.valid("json");
			return context.json(
				await context.get("runPromiseFn")(
					editor.repository.withProjectBuildPathFx(
						{
							projectId: request.packageId,
							expectedRevision: request.expectedRevision,
							contentHash: request.contentHash,
							requireCurrentProject: true,
						},
						context.get("games").importFx,
					),
				),
			);
		},
	);
