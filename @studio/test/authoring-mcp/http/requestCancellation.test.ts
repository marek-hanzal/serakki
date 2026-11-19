import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createScopedStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createScopedStudioMcpOwnershipFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHost,
	createProjectRepository,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const createFixtureFn = async (
	ports: Pick<createScopedStudioMcpOwnershipFx.Props, "boardCommandFx" | "refreshProjectFx">,
) => {
	const repository = await createProjectRepository();
	const host = await createMcpHost();
	const ownership = await Effect.runPromise(
		createScopedStudioMcpOwnershipFx({
			...ports,
			port: host.port,
			studio: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: () => undefined,
		}).pipe(Effect.provide(TestEngineImageLayer)),
	);
	host.attachFn(ownership);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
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
					token: "refresh-token",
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
