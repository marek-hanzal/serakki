import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { toFetchHandler } from "srvx/node";

import { startLocalStartServerFx } from "~electron/main/startLocalStartServerFx";
import { createFilesystemEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createFilesystemEditorMcpOwnershipFx";
import { handleMcpRequestFn } from "~/authoring-mcp/server/handleMcpRequestFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	createProjectRepository,
	registerMcpCleanup,
	reserveReleasedPort,
} from "~test/authoring-mcp/http/support/createMcpHarness";

/** Uses the native listener's packaged Fetch entry and the real scoped MCP callback owner. */
export const createNativeMcpCancellationFixtureFn = async (
	execution: Pick<
		createFilesystemEditorMcpOwnershipFx.Props,
		"boardCommandFx" | "refreshProjectFx"
	>,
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
			config: editorTestConfig,
			resources: [],
		}),
	);
	const port = await reserveReleasedPort();
	const records: string[] = [];
	const ownership = await Effect.runPromise(
		createFilesystemEditorMcpOwnershipFx({
			...execution,
			port,
			root: join(root, "editor"),
			editor: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: () => undefined,
			writeMcpLogFx: (record) =>
				Effect.sync(() => {
					records.push(record.message);
				}),
		}).pipe(Effect.provide(NodeServices.layer)),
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
			argv: [
				"--port",
				String(port),
			],
			root,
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
