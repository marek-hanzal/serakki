import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Deferred, Effect } from "effect";
import { toNodeHandler } from "srvx/node";
import { afterEach, expect, it, vi } from "vitest";
import { startLocalStartServerFx } from "~electron/main/startLocalStartServerFx";
import { createEditorMcpOwnershipFx } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createProjectRepository,
	createTestStorage,
	registerMcpCleanup,
	reserveReleasedPort,
} from "~test/authoring-mcp/http/support/createMcpHarness";
import { createApplicationApiTestHarnessFx } from "~test/application-backend/fx/createApplicationApiFx.test/createApplicationApiTestHarnessFx";

vi.mock("electron", () => ({
	app: {
		exit: vi.fn(),
	},
}));

afterEach(cleanupMcpHarnesses);

it("serves MCP-returned media URLs through the local listener and dispatcher with existing MCP authority", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-mcp-dispatcher-"));
	registerMcpCleanup(() =>
		rm(root, {
			recursive: true,
			force: true,
		}),
	);
	const repository = await createProjectRepository();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestConfig,
			resources: [],
		}),
	);
	const source = join(root, "tree.png");
	const png = Buffer.from(createTestPngBytes());
	await writeFile(source, png);
	const artworkId = "tree & crystal";
	await Effect.runPromise(
		repository.upsertResourceFilesFx({
			projectId: project.projectId,
			resources: [
				{
					uid: artworkId,
					title: "Tree",
					type: "artwork",
					path: source,
					size: png.length,
				},
			],
		}),
	);
	const port = await reserveReleasedPort();
	const tunnelClosed = Effect.runSync(Deferred.make<void>());
	const ownership = Effect.runSync(
		createEditorMcpOwnershipFx({
			port,
			editor: {
				type: "ready",
				repository,
			},
			storage: await createTestStorage(),
			runPromiseFn: Effect.runPromise,
			notifyOverviewChangedFn: () => {},
			notifyProjectChangedFn: () => {},
			boardCommandFx: (_projectId, commands) =>
				Effect.succeed({
					status: "success",
					text: "Captured Board",
					steps: commands.map(({ id }) => ({
						id,
						type: "screenshot" as const,
						status: "success" as const,
						result: {
							mimeType: "image/png" as const,
						},
					})),
					screenshots: commands.map(({ id }) => ({
						id,
						dataUrl: `data:image/png;base64,${png.toString("base64")}`,
					})),
				}),
			checkRemoteFx: () => Effect.void,
			tunnel: {
				openFx: () =>
					Effect.succeed({
						url: new URL("https://mcp.example.test"),
						closedFx: Deferred.await(tunnelClosed),
						closeFx: Deferred.succeed(tunnelClosed, undefined).pipe(Effect.asVoid),
					}),
			},
		}),
	);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const api = Effect.runSync(
		createApplicationApiTestHarnessFx(ownership, {
			type: "ready",
			repository,
		}),
	);
	const key = Symbol.for("serakki.test.mcp-listener-middleware");
	Reflect.set(
		globalThis,
		key,
		toNodeHandler((request) => api.fetch(request)),
	);
	registerMcpCleanup(() => {
		Reflect.deleteProperty(globalThis, key);
	});
	await mkdir(join(root, "server"));
	await writeFile(
		join(root, "server/index.mjs"),
		'export const middleware = (...args) => globalThis[Symbol.for("serakki.test.mcp-listener-middleware")](...args);',
	);
	const server = await Effect.runPromise(
		startLocalStartServerFx({
			argv: [
				"--port",
				String(port),
			],
			root,
			packaged: false,
			runtimeMetadataPath: join(root, "runtime.json"),
		}),
	);
	registerMcpCleanup(server.closeFn);
	const client = await connectMcpClient(port);
	const requests = [
		{
			name: "artwork_preview",
			arguments: {
				artworkId,
			},
		},
		{
			name: "artwork_atlas",
			arguments: {
				artworks: [
					{
						artworkId,
					},
				],
			},
		},
		{
			name: "board_command",
			arguments: {
				commands: [
					{
						id: "capture",
						type: "screenshot",
					},
				],
			},
		},
	];
	const urls: string[] = [];
	for (const request of requests) {
		const result = await client.callTool(request);
		expect(result.isError).not.toBe(true);
		const text = result.content.find(
			(part) => part.type === "text" && part.text.includes("Download: "),
		);
		const image = result.content.find((part) => part.type === "image");
		const url =
			text?.type === "text" ? text.text.match(/Download: (https?:\/\/\S+)/u)?.[1] : undefined;
		if (url === undefined || image?.type !== "image")
			throw new Error("Expected a returned image and URL.");
		expect(new URL(url).origin).toBe(server.origin);
		const response = await fetch(url);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(Buffer.from(await response.arrayBuffer())).toEqual(
			Buffer.from(image.data, "base64"),
		);
		expect(
			(
				await fetch(url, {
					headers: {
						Origin: "https://foreign.example",
					},
				})
			).status,
		).toBe(403);
		urls.push(url);
	}
	for (const path of [
		"/api/artworks/tree/source",
		"/api/artworks/atlas/extra",
		"/api/artworks/tree/preview/extra",
		"/api/board/screenshots/short.png",
		`/api/board/screenshots/${"a".repeat(32)}.jpg`,
		"/api/media/editor",
	])
		expect((await fetch(new URL(path, server.origin))).status).toBe(404);
	await client.close();
	await Effect.runPromise(
		ownership.configureFx({
			type: "ngrok",
			authtoken: "test",
			domain: "mcp.example.test",
		}),
	);
	await Effect.runPromise(ownership.startRemoteFx);
	expect((await fetch(new URL("/api/mcp", server.origin))).status).toBe(401);
	for (const url of urls) expect((await fetch(url)).status).toBe(200);
	ownership.clearProjectContextFn(project.projectId);
	for (const url of urls) expect((await fetch(url)).status).toBe(404);
}, 30_000);
