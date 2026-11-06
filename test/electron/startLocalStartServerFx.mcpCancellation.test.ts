import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
} from "~test/authoring-mcp/http/support/createMcpHarness";
import { createNativeMcpCancellationFixtureFn } from "./startLocalStartServerFx.mcpCancellation.test/createNativeMcpCancellationFixtureFn";

const backend = vi.hoisted(() => ({
	fetchFn: vi.fn<(request: Request) => Response | Promise<Response>>(),
}));
vi.mock("~/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => ({
		mcpFetchFn: backend.fetchFn,
	})),
}));
vi.mock("electron", () => ({
	app: {
		exit: vi.fn(),
	},
	session: {
		defaultSession: {
			cookies: {
				set: vi.fn(async () => undefined),
			},
		},
	},
}));

afterEach(cleanupMcpHarnesses);

it("cancels current SDK Board admission through the native Fetch listener without cancelling a sibling", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const otherEntered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	let interrupted = false;
	let otherInterrupted = false;
	const executed: string[] = [];
	const fixture = await createNativeMcpCancellationFixtureFn({
		boardCommandFx: (_projectId, commands) => {
			const cancelled = commands[0]?.id === "cancelled";
			return Effect.gen(function* () {
				yield* Deferred.succeed(cancelled ? entered : otherEntered, undefined);
				yield* Deferred.await(release);
				executed.push(cancelled ? "cancelled" : "other");
				return {
					status: "success" as const,
					text: "settled",
					steps: [],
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
	backend.fetchFn.mockImplementation(fixture.fetchFn);
	const client = await connectMcpClient(fixture.port);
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
		.catch(() => "aborted");
	let other: Promise<unknown> | undefined;
	try {
		await Effect.runPromise(Deferred.await(entered));
		other = client.callTool({
			name: "board_snapshot",
			arguments: {},
		});
		await Effect.runPromise(Deferred.await(otherEntered));
		abort.abort();
		expect(await cancelled).toBe("aborted");
		await vi.waitFor(() => expect(interrupted).toBe(true));
		expect(otherInterrupted).toBe(false);
		expect(executed).toEqual([]);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await other;
	}
	expect(executed).toEqual([
		"other",
	]);
	expect(otherInterrupted).toBe(false);
	expect(fixture.records).toContain("Studio MCP tool started");
});

it("propagates a legacy raw Fetch disconnect through the native listener before delayed work can run", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	let interrupted = false;
	let executed = false;
	const fixture = await createNativeMcpCancellationFixtureFn({
		boardCommandFx: () =>
			Effect.gen(function* () {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
				executed = true;
				return {
					status: "success" as const,
					text: "settled",
					steps: [],
					screenshots: [],
				};
			}).pipe(
				Effect.onInterrupt(() =>
					Effect.sync(() => {
						interrupted = true;
					}),
				),
			),
	});
	backend.fetchFn.mockImplementation(fixture.fetchFn);
	const abort = new AbortController();
	const pending = fetch(fixture.url, {
		method: "POST",
		signal: abort.signal,
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: {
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
		}),
	})
		.then((response) => response.text())
		.catch(() => "aborted");
	try {
		await Effect.runPromise(Deferred.await(entered));
		abort.abort();
		expect(await pending).toBe("aborted");
		await vi.waitFor(() => expect(interrupted).toBe(true));
		expect(executed).toBe(false);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
	}
});

it("joins an admitted Refresh during native cancellation and MCP shutdown before releasing callback ownership", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	let committed = false;
	let settled = false;
	let closed = false;
	const fixture = await createNativeMcpCancellationFixtureFn({
		boardCommandFx: () => Effect.die("Refresh must not run Board commands."),
		refreshProjectFx: (projectId) =>
			Effect.gen(function* () {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
				committed = true;
				return {
					status: "refreshed" as const,
					token: "refresh-token",
					projectId,
					revision: 2,
					itemCount: 0,
					resourceCount: 0,
				};
			}).pipe(
				Effect.uninterruptible,
				Effect.ensuring(
					Effect.sync(() => {
						settled = true;
					}),
				),
			),
	});
	backend.fetchFn.mockImplementation(fixture.fetchFn);
	const client = await connectMcpClient(fixture.port);
	const abort = new AbortController();
	const pending = client
		.callTool(
			{
				name: "refresh_project",
				arguments: {},
			},
			{
				signal: abort.signal,
			},
		)
		.catch(() => "aborted");
	let closing: Promise<void> | undefined;
	try {
		await Effect.runPromise(Deferred.await(entered));
		abort.abort();
		expect(await pending).toBe("aborted");
		closing = Effect.runPromise(fixture.ownership.closeFx).then(() => {
			closed = true;
		});
		await Effect.runPromise(Effect.yieldNow);
		expect({
			committed,
			settled,
			closed,
		}).toEqual({
			committed: false,
			settled: false,
			closed: false,
		});
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await closing;
	}
	expect({
		committed,
		settled,
		closed,
	}).toEqual({
		committed: true,
		settled: true,
		closed: true,
	});
});
