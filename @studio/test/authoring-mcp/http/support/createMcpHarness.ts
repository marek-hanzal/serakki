import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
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
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { toFetchHandler, toNodeHandler } from "srvx/node";

import { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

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
): Promise<OwnedStudioProjectRepository> => {
	const root = await mkdtemp(join(tmpdir(), "serakki-studio-mcp-projects-"));
	registerCleanup(() =>
		rm(root, {
			force: true,
			recursive: true,
		}),
	);
	const repository = await Effect.runPromise(
		createFilesystemStudioProjectRepositoryFx({
			catalogPath: join(root, "projects.json"),
			projectsRoot: join(root, "projects"),
		}).pipe(Effect.provide(TestNodeServicesLayer)),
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
	let ownership: createStudioMcpOwnershipFx.Output | undefined;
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
		attachFn: (candidate: createStudioMcpOwnershipFx.Output) => {
			ownership = candidate;
		},
	};
};

export const connectMcpClient = async (port: number) => {
	const client = new Client(
		{
			name: "serakki-studio-test",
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
	readonly ownership: createStudioMcpOwnershipFx.Output;
	readonly port: number;
	readonly repository: OwnedStudioProjectRepository;
}

export const createMcpHarness = async (
	runPromiseFn: createStudioMcpOwnershipFx.Props["runPromiseFn"] = Effect.runPromise,
	notifyProjectChanged: (projectId: string) => void = () => undefined,
	writeMcpLogFx?: createStudioMcpOwnershipFx.Props["writeMcpLogFx"],
	boardCommandFx: createStudioMcpOwnershipFx.Props["boardCommandFx"] = () =>
		Effect.fail(new Error("Board is unavailable in this harness.")),
	refreshProjectFx?: createStudioMcpOwnershipFx.Props["refreshProjectFx"],
): Promise<McpHarness> => {
	const repository = await createProjectRepository();
	const host = await createMcpHost();
	const port = host.port;
	const ownership = Effect.runSync(
		createStudioMcpOwnershipFx({
			port,
			boardCommandFx,
			refreshProjectFx,
			writeMcpLogFx,
			studio: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: notifyProjectChanged,
			runPromiseFn,
		}).pipe(Effect.provide(TestEngineImageLayer)),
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

export const readMcpProjectTokenFn = async (client: Client): Promise<string> => {
	const result = await client.callTool({
		name: "project_json",
		arguments: {},
	});
	const receipt = result.structuredContent;
	if (
		result.isError ||
		!isMatching(
			{
				token: P.string,
			},
			receipt,
		)
	)
		throw new Error(`Could not read the MCP project token: ${JSON.stringify(result)}`);
	return receipt.token;
};

export const readMcpReceiptTokenFn = (result: {
	readonly isError?: boolean;
	readonly structuredContent?: unknown;
}): string => {
	const receipt = result.structuredContent;
	if (
		result.isError ||
		!isMatching(
			{
				token: P.string,
			},
			receipt,
		)
	)
		throw new Error(`Missing accepted MCP write token: ${JSON.stringify(result)}`);
	return receipt.token;
};
