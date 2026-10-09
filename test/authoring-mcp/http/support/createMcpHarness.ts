import {
	createServer,
	type IncomingMessage,
	type RequestListener,
	type Server,
	type ServerResponse,
} from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { toFetchHandler, toNodeHandler } from "srvx/node";

import {
	createEditorMcpOwnershipFx,
	type ServerOwnership,
} from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import { createFilesystemEditorMcpStorageFx } from "~/authoring-mcp/storage/createFilesystemEditorMcpStorageFx";
import { createFilesystemEditorProjectRepositoryFx } from "~/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";

const cleanups: Array<() => Promise<void> | void> = [];

export const registerMcpCleanup = (cleanup: () => Promise<void> | void) => {
	cleanups.push(cleanup);
};

export const cleanupMcpHarnesses = async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
};

export const jsonToolInputFn = (input: unknown) => ({
	input: JSON.stringify(input),
});

export const createProjectRepository = async (
	registerCleanup: (cleanup: () => Promise<void>) => void = registerMcpCleanup,
): Promise<OwnedEditorProjectRepository> => {
	const root = await mkdtemp(join(tmpdir(), "serakki-editor-mcp-projects-"));
	registerCleanup(() =>
		rm(root, {
			force: true,
			recursive: true,
		}),
	);
	const repository = await Effect.runPromise(
		createFilesystemEditorProjectRepositoryFx({
			catalogPath: join(root, "projects.json"),
			projectsRoot: join(root, "projects"),
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	registerCleanup(() => Effect.runPromise(repository.closeFx));
	return repository;
};

export const reserveReleasedPort = () =>
	new Promise<number>((resolve, reject) => {
		const server = createServer();
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (address === null || typeof address === "string") {
				reject(new Error("Expected an ephemeral TCP port."));
				return;
			}
			server.close((error) => (error === undefined ? resolve(address.port) : reject(error)));
		});
	});

export const createMcpHost = async (
	registerCleanup: (cleanup: () => Promise<void> | void) => void = registerMcpCleanup,
) => {
	let ownership: ServerOwnership | undefined;
	const fetchHandlerFn = toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
		if (ownership?.handleRequestFn(request, response)) return;
		response.writeHead(404).end();
	});
	// Keep the Web route boundary; srvx otherwise unwraps its own Node adapter.
	const nodeHandlerFn = toNodeHandler((request) => fetchHandlerFn(request));
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: srvx declares a Node/HTTP2 intersection, but this server only supplies Node HTTP requests.
	const server = createServer(nodeHandlerFn as RequestListener);
	const port = await new Promise<number>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (address === null || typeof address === "string") {
				reject(new Error("Expected an ephemeral TCP port."));
				return;
			}
			resolve(address.port);
		});
	});
	registerCleanup(
		() =>
			new Promise<void>((resolve, reject) => {
				server.closeAllConnections();
				server.close((error) => (error === undefined ? resolve() : reject(error)));
			}),
	);
	return {
		port,
		server,
		attachFn: (candidate: ServerOwnership) => {
			ownership = candidate;
		},
	};
};

export const createTestStorage = async (ngrok?: {
	readonly authtoken: string;
	readonly domain: string;
}) => {
	const directory = await mkdtemp(join(tmpdir(), "serakki-editor-mcp-storage-"));
	registerMcpCleanup(() =>
		rm(directory, {
			force: true,
			recursive: true,
		}),
	);
	const storage = await Effect.runPromise(
		createFilesystemEditorMcpStorageFx({
			root: join(directory, "editor"),
			runPromiseFn: Effect.runPromise,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	if (ngrok !== undefined) await Effect.runPromise(storage.writeNgrokFx(ngrok));
	return storage;
};

export const connectMcpClient = async (port: number) => {
	const client = new Client(
		{
			name: "serakki-editor-test",
			version: "1.0.0",
		},
		{
			versionNegotiation: {
				mode: {
					pin: "2026-07-28",
				},
			},
		},
	);
	registerMcpCleanup(() => client.close());
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/api/mcp`)),
	);
	return client;
};

export interface McpHarness {
	readonly server: Server;
	readonly ownership: ServerOwnership;
	readonly port: number;
	readonly repository: OwnedEditorProjectRepository;
}

export const createMcpHarness = async (
	runPromiseFn: createEditorMcpOwnershipFx.Props["runPromiseFn"] = Effect.runPromise,
	notifyProjectChanged: (projectId: string) => void = () => undefined,
	writeMcpLogFx?: createEditorMcpOwnershipFx.Props["writeMcpLogFx"],
	boardCommandFx: createEditorMcpOwnershipFx.Props["boardCommandFx"] = () =>
		Effect.fail(new Error("Board is unavailable in this harness.")),
	refreshProjectFx?: createEditorMcpOwnershipFx.Props["refreshProjectFx"],
): Promise<McpHarness> => {
	const repository = await createProjectRepository();
	const host = await createMcpHost();
	const port = host.port;
	const storage = await createTestStorage();
	const ownership = Effect.runSync(
		createEditorMcpOwnershipFx({
			port,
			boardCommandFx,
			refreshProjectFx,
			writeMcpLogFx,
			editor: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: notifyProjectChanged,
			storage,
			runPromiseFn,
			tunnel: {
				openFx: () =>
					Effect.fail(new Error("Remote MCP is unavailable in the local harness.")),
			},
		}),
	);
	host.attachFn(ownership);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
	return {
		ownership,
		port,
		repository,
		server: host.server,
	};
};
