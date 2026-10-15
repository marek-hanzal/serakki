import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { Hono } from "hono";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";
import { GameApi, type GameApiEnvironment } from "~/game-catalog/http/GameApi";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { ResourceApi } from "~/resource-delivery/http/ResourceApi";
import type { FilesystemGameDirectoryCatalog } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-game-http-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("wires the same exact non-UUID resource session through media lookup and owner-scoped release admission", async () => {
	const sessionId = "resource:session /% exact";
	const readResourceFn = vi.fn<FilesystemGameDirectoryCatalog["readResourceFn"]>(() => undefined);
	const releaseResourcesFx = vi.fn<FilesystemGameDirectoryCatalog["releaseResourcesFx"]>(
		() => Effect.void,
	);
	const unusedFx = Effect.die("Unexpected catalog operation");
	const games: FilesystemGameDirectoryCatalog = {
		listFx: unusedFx,
		readFx: () => unusedFx,
		importFx: () => unusedFx,
		removeFx: () => unusedFx,
		releaseResourcesFx,
		releaseConsumerFx: () => unusedFx,
		closeFx: unusedFx,
		readResourceFn,
	};
	const app = new Hono<GameApiEnvironment>()
		.use("*", async (context, next) => {
			context.set("runPromiseFn", Effect.runPromise);
			context.set("games", games);
			context.set("clientId", "owner");
			await next();
		})
		.route("/api", GameApi)
		.route("/api", ResourceApi);
	const media = await app.request(
		`/api/media/game?${new URLSearchParams({
			sessionId,
			resourceUid: JSON.stringify("cover"),
		})}`,
	);
	expect(media.status).toBe(404);
	expect(readResourceFn).toHaveBeenCalledExactlyOnceWith(sessionId, "cover");
	const releaseFn = (sessionIds: readonly string[]) =>
		app.request("/api/games/release", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				sessionIds,
			}),
		});
	expect(
		(
			await releaseFn([
				sessionId,
			])
		).status,
	).toBe(200);
	expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith("owner", [
		sessionId,
	]);
	expect(
		(
			await releaseFn(
				Array.from(
					{
						length: 257,
					},
					() => sessionId,
				),
			)
		).status,
	).toBe(400);
	expect(releaseResourcesFx).toHaveBeenCalledOnce();
});

it("captures exact game identity and resources for the requesting HTTP client and releases only its own sessions", async () => {
	const packageId = "game:\udc00";
	const input = join(root, "source");
	await Effect.runPromise(
		writeTestGameDirectoryFx(input, testGameDirectoryConfig, packageId).pipe(
			Effect.provide(NodeServices.layer),
		),
	);
	const games = await Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			bundledRoot: join(root, "bundled"),
			userRoot: join(root, "catalog"),
			runtime: "game",
			apiBaseUrl: "http://localhost/api",
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const app = new Hono<GameApiEnvironment>()
		.use("*", async (context, next) => {
			context.set("runPromiseFn", Effect.runPromise);
			context.set("games", games);
			context.set("isClientActiveFn", () => true);
			context.set("editorProjects", {
				type: "unavailable",
				message: "No editor",
			});
			context.set("clientId", context.req.header("X-Serakki-Client") ?? "");
			await next();
		})
		.route("/api", GameApi)
		.route("/api", ResourceApi);
	const connectionFn = (clientId: string): BackendConnection => ({
		baseUrl: "http://localhost/api",
		clientId,
		readyFx: Effect.void,
		subscribeSessionReplacedFn: () => () => {},
		fetchFn: (input, init) => {
			const headers = new Headers(init?.headers);
			headers.set("X-Serakki-Client", clientId);
			return Promise.resolve(
				app.fetch(
					new Request(input, {
						...init,
						headers,
					}),
				),
			);
		},
	});
	const owner = await Effect.runPromise(createHttpGameDirectoryStorageFx(connectionFn("owner")));
	const other = await Effect.runPromise(createHttpGameDirectoryStorageFx(connectionFn("other")));
	await Effect.runPromise(owner.importFx!(input));
	const [game] = await Effect.runPromise(owner.readFx(packageId));
	if (game?.resourceSessionId === undefined) throw new Error("Missing game URL session");
	expect(game.packageId).toBe(packageId);
	const resource = game.resources.find(({ uid }) => uid === "asset-water");
	if (resource === undefined) throw new Error("Missing source resource");
	expect(resource.url).toMatch(/^http:\/\/localhost\/api\/media\/game\?/);
	expect((await app.request(resource.url)).status).toBe(200);
	await Effect.runPromise(
		other.releaseResourcesFx!([
			game.resourceSessionId,
		]),
	);
	expect((await app.request(resource.url)).status).toBe(200);
	await Effect.runPromise(
		owner.releaseResourcesFx!([
			game.resourceSessionId,
		]),
	);
	expect((await app.request(resource.url)).status).toBe(404);
});

it("retires a stale acquisition without releasing a successor from the same HTTP client identity", async () => {
	const input = join(root, "source");
	await Effect.runPromise(
		writeTestGameDirectoryFx(input, testGameDirectoryConfig, "game").pipe(
			Effect.provide(NodeServices.layer),
		),
	);
	const games = await Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			bundledRoot: join(root, "bundled"),
			userRoot: join(root, "catalog"),
			runtime: "game",
			apiBaseUrl: "http://localhost/api",
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	await Effect.runPromise(games.importFx(input));
	let active = true;
	let finishFn = () => {};
	let acquiredFn = () => {};
	const gate = new Promise<void>((resolve) => {
		finishFn = resolve;
	});
	const acquired = new Promise<void>((resolve) => {
		acquiredFn = resolve;
	});
	let sessionId: string | undefined;
	const app = new Hono<GameApiEnvironment>()
		.onError((_error, context) =>
			context.json(
				{
					error: "Client closed",
				},
				500,
			),
		)
		.use("*", async (context, next) => {
			context.set("runPromiseFn", Effect.runPromise);
			context.set("games", {
				...games,
				readFx: (id, clientId) =>
					games.readFx(id, clientId).pipe(
						Effect.tap((files) =>
							Effect.sync(() => {
								sessionId = files[0]?.resourceSessionId;
								acquiredFn();
							}),
						),
						Effect.tap(() => Effect.promise(() => gate)),
					),
			});
			context.set("editorProjects", {
				type: "unavailable",
				message: "No editor",
			});
			context.set("clientId", "owner");
			context.set("isClientActiveFn", () => active);
			await next();
		})
		.route("/api", GameApi);
	const pending = app.request("http://localhost/api/games/read", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			packageId: "game",
		}),
	});
	await acquired;
	if (sessionId === undefined) throw new Error("Missing acquired URL session");
	expect(games.readResourceFn(sessionId, "asset-water")).toBeDefined();
	active = false;
	const [successor] = await Effect.runPromise(games.readFx("game", "owner"));
	if (successor?.resourceSessionId === undefined)
		throw new Error("Missing successor URL session");
	finishFn();
	expect((await pending).status).toBe(500);
	expect(games.readResourceFn(sessionId, "asset-water")).toBeUndefined();
	expect(games.readResourceFn(successor.resourceSessionId, "asset-water")).toBeDefined();
});
