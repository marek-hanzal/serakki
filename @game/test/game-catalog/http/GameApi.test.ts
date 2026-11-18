import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { Effect } from "effect";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/fx/createFilesystemGameDirectoryCatalogFx";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { type FilesystemGameDirectoryCatalog } from "~/game-catalog/service/FilesystemGameDirectoryCatalog";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";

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
	const app = createDataApiTestFn({
		games: games,
		clientId: "owner",
	});
	const media = await app.request(
		`/api/media/game?${new URLSearchParams({
			sessionId,
			resourceUid: JSON.stringify(6101),
		})}`,
	);
	expect(media.status).toBe(404);
	expect(readResourceFn).toHaveBeenCalledExactlyOnceWith(sessionId, 6101);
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
			Effect.provide(TestNodeServicesLayer),
		),
	);
	const games = await Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			mode: "game",
			bundledRoot: join(root, "bundled"),
			userRoot: join(root, "catalog"),
			apiBaseUrl: "http://localhost/api",
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);
	const app = createDataApiTestFn({
		games: games,
		isClientActiveFn: () => true,
		studioProjects: {
			type: "unavailable",
			message: "No studio",
		},
		clientId: "owner",
	});
	const connectionFn = (clientId: string): BackendConnection => ({
		baseUrl: "http://localhost/api",
		readyFx: Effect.void,
		localEvents: IdleBackendEvents,
		subscribeSessionReplacedFn: () => () => {},
		fetchFn: (input, init) => {
			const headers = new Headers(input instanceof Request ? input.headers : undefined);
			new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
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
	const resource = game.resources.find(({ uid }) => uid === U.waterArtwork);
	if (resource === undefined) throw new Error("Missing source resource");
	expect((await app.request(resource.url)).status).toBe(200);
	await Effect.runPromise(
		Effect.flip(
			other.releaseResourcesFx!([
				game.resourceSessionId,
			]),
		),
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
			Effect.provide(TestNodeServicesLayer),
		),
	);
	const games = await Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			mode: "game",
			bundledRoot: join(root, "bundled"),
			userRoot: join(root, "catalog"),
			apiBaseUrl: "http://localhost/api",
		}).pipe(Effect.provide(TestNodeServicesLayer)),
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
	const app = createDataApiTestFn({
		games: {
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
		},
		studioProjects: {
			type: "unavailable",
			message: "No studio",
		},
		clientId: "owner",
		isClientActiveFn: () => active,
	});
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
	expect(games.readResourceFn(sessionId, U.waterArtwork)).toBeDefined();
	active = false;
	const [successor] = await Effect.runPromise(games.readFx("game", "owner"));
	if (successor?.resourceSessionId === undefined)
		throw new Error("Missing successor URL session");
	finishFn();
	expect((await pending).status).toBe(500);
	expect(games.readResourceFn(sessionId, U.waterArtwork)).toBeUndefined();
	expect(games.readResourceFn(successor.resourceSessionId, U.waterArtwork)).toBeDefined();
});
