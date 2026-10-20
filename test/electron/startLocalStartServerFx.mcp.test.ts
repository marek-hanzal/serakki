import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { toFetchHandler } from "srvx/node";
import { afterEach, expect, it, vi } from "vitest";
import { startLocalStartServerFx } from "~electron/main/startLocalStartServerFx";
import { createEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createEditorMcpOwnershipFx";
import { handleMcpRequestFn } from "~/authoring-mcp/handler/handleMcpRequestFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import { createTestImage } from "~test/image-processing/testImage";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createProjectRepository,
	registerMcpCleanup,
	reserveReleasedPort,
} from "~test/authoring-mcp/http/support/createMcpHarness";

const mcpBackend = vi.hoisted(() => ({
	fetchFn: vi.fn<(request: Request) => Response | Promise<Response>>(),
}));

vi.mock("~/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => ({
		mcpFetchFn: mcpBackend.fetchFn,
	})),
}));

vi.mock("electron", () => ({
	app: {
		exit: vi.fn(),
	},
	session: {
		defaultSession: {
			cookies: {
				set: vi.fn(async () => {}),
			},
		},
	},
}));

afterEach(cleanupMcpHarnesses);

it("serves MCP-returned media URLs through the local listener and public Start handler", async () => {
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
	const source = join(root, "tree.avif");
	const png = Buffer.from(createTestPngBytes());
	const artwork = await createTestImage({
		width: 1,
		height: 1,
	});
	await writeFile(source, artwork);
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
					size: artwork.length,
				},
			],
		}),
	);
	const port = await reserveReleasedPort();
	const ownership = Effect.runSync(
		createEditorMcpOwnershipFx({
			port,
			editor: {
				type: "ready",
				repository,
			},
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
		}),
	);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	mcpBackend.fetchFn.mockImplementation(
		toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
			if (!ownership.handleRequestFn(request, response)) response.writeHead(404).end();
		}),
	);
	const key = Symbol.for("serakki.test.mcp-listener-fetch");
	Reflect.set(globalThis, key, (request: Request) => handleMcpRequestFn(request));
	registerMcpCleanup(() => {
		Reflect.deleteProperty(globalThis, key);
	});
	await mkdir(join(root, "server"));
	await writeFile(
		join(root, "server/index.mjs"),
		'export default { fetch: (request) => globalThis[Symbol.for("serakki.test.mcp-listener-fetch")](request) };',
	);
	const server = await Effect.runPromise(
		startLocalStartServerFx({
			argv: [
				"--port",
				String(port),
			],
			root,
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
		).toBe(200);
		urls.push(url);
	}
	const proxyClient = new Client({
		name: "manual-proxy-test",
		version: "1.0.0",
	});
	registerMcpCleanup(() => proxyClient.close());
	await proxyClient.connect(
		new StreamableHTTPClientTransport(new URL("/api/mcp", server.origin), {
			requestInit: {
				headers: {
					Host: "public.example.test",
					Origin: "https://public.example.test",
					"X-Forwarded-Host": "internal.example.test, public.example.test:8443",
					"X-Forwarded-Proto": "http, https",
				},
			},
		}),
	);
	for (const request of requests) {
		const result = await proxyClient.callTool(request);
		expect(result.isError).not.toBe(true);
		const text = result.content.find(
			(part) => part.type === "text" && part.text.includes("Download: "),
		);
		const url =
			text?.type === "text" ? text.text.match(/Download: (https?:\/\/\S+)/u)?.[1] : undefined;
		if (url === undefined) throw new Error("Expected a proxied download URL.");
		expect(new URL(url).origin).toBe("https://public.example.test:8443");
		expect(
			(await fetch(new URL(new URL(url).pathname + new URL(url).search, server.origin)))
				.status,
		).toBe(200);
	}
	await proxyClient.close();
	const localResult = await client.callTool(requests[0]!);
	expect(
		localResult.content.some(
			(part) => part.type === "text" && part.text.includes(`Download: ${server.origin}/`),
		),
	).toBe(true);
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
	ownership.clearProjectContextFn(project.projectId);
	for (const url of urls) expect((await fetch(url)).status).toBe(404);
}, 30_000);
