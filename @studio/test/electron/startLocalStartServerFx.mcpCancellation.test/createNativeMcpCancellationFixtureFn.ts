import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect } from "effect";
import { toFetchHandler } from "srvx/node";

import { startLocalStartServerFx } from "~studio-electron/main/startLocalStartServerFx";
import { createScopedStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createScopedStudioMcpOwnershipFx";
import { handleMcpRequestFn } from "~studio/authoring-mcp/handler/handleMcpRequestFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	createProjectRepository,
	registerMcpCleanup,
	reserveReleasedPort,
} from "~test/authoring-mcp/http/support/createMcpHarness";

/** Uses the native listener's packaged Fetch entry and the real scoped MCP callback owner. */
export const createNativeMcpCancellationFixtureFn = async (
	execution: Pick<createScopedStudioMcpOwnershipFx.Props, "boardCommandFx" | "refreshProjectFx">,
) => {
	const root = await mkdtemp(join(tmpdir(), "serakki-native-mcp-cancellation-"));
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
			config: studioTestConfig,
			resources: [],
		}),
	);
	const port = await reserveReleasedPort();
	const records: string[] = [];
	const ownership = await Effect.runPromise(
		createScopedStudioMcpOwnershipFx({
			...execution,
			port,
			studio: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: () => undefined,
			writeMcpLogFx: (record) =>
				Effect.sync(() => {
					records.push(record.message);
				}),
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const fetchFn = toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
		if (!ownership.handleRequestFn(request, response)) response.writeHead(404).end();
	});
	const key = Symbol.for("serakki.test.native-mcp-cancellation-fetch");
	Reflect.set(globalThis, key, (request: Request) => handleMcpRequestFn(request));
	registerMcpCleanup(() => {
		Reflect.deleteProperty(globalThis, key);
	});
	await mkdir(join(root, "server"));
	await writeFile(
		join(root, "server/index.mjs"),
		'export default { fetch: (request) => globalThis[Symbol.for("serakki.test.native-mcp-cancellation-fetch")](request) };',
	);
	const listener = await Effect.runPromise(
		startLocalStartServerFx({
			root,
			argv: [
				"--port",
				String(port),
			],
			runtimeMetadataPath: join(root, "runtime.json"),
		}),
	);
	registerMcpCleanup(listener.closeFn);
	return {
		ownership,
		port,
		records,
		fetchFn,
		url: new URL("/api/mcp", listener.origin),
	};
};
