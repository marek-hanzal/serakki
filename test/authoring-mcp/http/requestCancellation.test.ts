import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { McpServer, type ServerContext } from "@modelcontextprotocol/server";
import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createFilesystemEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createFilesystemEditorMcpOwnershipFx";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHost,
	createProjectRepository,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const createFixtureFn = async (
	ports: Pick<createFilesystemEditorMcpOwnershipFx.Props, "boardCommandFx" | "refreshProjectFx">,
) => {
	const repository = await createProjectRepository();
	const root = await mkdtemp(join(tmpdir(), "serakki-mcp-cancellation-"));
	registerMcpCleanup(() =>
		rm(root, {
			recursive: true,
			force: true,
		}),
	);
	const host = await createMcpHost();
	const ownership = await Effect.runPromise(
		createFilesystemEditorMcpOwnershipFx({
			...ports,
			port: host.port,
			root,
			editor: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: () => undefined,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	host.attachFn(ownership);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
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
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(host.port);
	await client.listTools();
	return {
		client,
		ownership,
		project,
		repository,
		server: host.server,
	};
};

it("interrupts disconnected Board admission without cancelling another request or executing later", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const otherEntered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const disconnected = Deferred.makeUnsafe<void>();
	let interrupted = false;
	let otherInterrupted = false;
	let executions = 0;
	let otherCompleted = false;
	const { client, server } = await createFixtureFn({
		boardCommandFx: (_projectId, commands) => {
			const cancelled = commands[0]?.id === "cancelled";
			return Effect.gen(function* () {
				yield* Deferred.succeed(cancelled ? entered : otherEntered, undefined);
				yield* Deferred.await(release);
				if (cancelled) executions += 1;
				return {
					status: "success" as const,
					steps: [],
					text: "settled",
					screenshots: [],
				};
			}).pipe(
				Effect.onInterrupt(() =>
					Effect.sync(() => {
						if (cancelled) interrupted = true;
						else otherInterrupted = true;
					}),
				),
			);
		},
	});
	server.once("request", (_request, response) => {
		response.once("close", () => Effect.runSync(Deferred.succeed(disconnected, undefined)));
	});
	const abort = new AbortController();
	const cancelled = client
		.callTool(
			{
				name: "board_command",
				arguments: {
					commands: [
						{
							id: "cancelled",
							type: "reset",
						},
					],
				},
			},
			{
				signal: abort.signal,
			},
		)
		.then(
			() => "completed",
			() => "aborted",
		);
	await Effect.runPromise(Deferred.await(entered));
	const other = client
		.callTool({
			name: "board_snapshot",
			arguments: {},
		})
		.then(
			(result) => {
				otherCompleted = true;
				return result;
			},
			() => undefined,
		);
	try {
		await Effect.runPromise(Deferred.await(otherEntered));
		abort.abort();
		expect(await cancelled).toBe("aborted");
		await Effect.runPromise(Deferred.await(disconnected));
		await vi.waitFor(() => expect(interrupted).toBe(true));
		expect(otherInterrupted).toBe(false);
		expect(otherCompleted).toBe(false);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
	}
	expect((await other)?.isError).not.toBe(true);
	expect(otherCompleted).toBe(true);
	expect(executions).toBe(0);
	expect(otherInterrupted).toBe(false);
});

it("interrupts disconnected Refresh admission without performing the delayed replacement", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const settled = Deferred.makeUnsafe<void>();
	let interrupted = false;
	let replaced = false;
	const { client } = await createFixtureFn({
		boardCommandFx: () => Effect.die("Refresh must not execute Board commands."),
		refreshProjectFx: (projectId) =>
			Effect.gen(function* () {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
				replaced = true;
				return {
					status: "refreshed" as const,
					projectId,
					revision: 1,
					itemCount: 0,
					resourceCount: 0,
				};
			}).pipe(
				Effect.onInterrupt(() =>
					Effect.sync(() => {
						interrupted = true;
					}),
				),
				Effect.ensuring(Deferred.succeed(settled, undefined)),
			),
	});
	const abort = new AbortController();
	const call = client
		.callTool(
			{
				name: "refresh_project",
				arguments: {},
			},
			{
				signal: abort.signal,
			},
		)
		.then(
			() => "completed",
			() => "aborted",
		);
	try {
		await Effect.runPromise(Deferred.await(entered));
		abort.abort();
		expect(await call).toBe("aborted");
		await vi.waitFor(() => expect(interrupted).toBe(true));
		expect(replaced).toBe(false);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
	}
	await Effect.runPromise(Deferred.await(settled));
	expect(replaced).toBe(false);
	expect(interrupted).toBe(true);
});

it("rejects callback admission cancelled during SDK validation before synchronous native dispatch", async () => {
	const registration = vi.spyOn(McpServer.prototype, "registerTool");
	let executions = 0;
	try {
		const { project, repository } = await createFixtureFn({
			boardCommandFx: () =>
				Effect.sync(() => {
					executions += 1;
					return {
						status: "success" as const,
						steps: [],
						text: "unexpected",
						screenshots: [],
					};
				}),
		});
		vi.spyOn(repository, "readProjectFx").mockReturnValue(Effect.succeed(project));
		const callbackFn = registration.mock.calls.find(([name]) => name === "board_command")?.[2];
		if (callbackFn === undefined) throw new Error("Missing registered Board callback.");
		const abort = new AbortController();
		abort.abort();
		const unusedFn = () => Promise.reject(new Error("Unexpected SDK request operation."));
		const context: ServerContext = {
			mcpReq: {
				id: "already-cancelled",
				method: "tools/call",
				signal: abort.signal,
				requestState: () => undefined,
				send: unusedFn,
				notify: unusedFn,
				log: unusedFn,
				elicitInput: unusedFn,
				requestSampling: unusedFn,
			},
		};
		await expect(
			callbackFn(
				{
					commands: [
						{
							id: "reset",
							type: "reset",
						},
					],
				},
				context,
			),
		).rejects.toBeDefined();
		expect(executions).toBe(0);
	} finally {
		registration.mockRestore();
		vi.restoreAllMocks();
	}
});
