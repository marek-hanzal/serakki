import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import {
	studioTestConfig,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	readMcpProjectTokenFn,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("settles a late MCP response after client disconnect without an unhandled rejection", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const settled = Deferred.makeUnsafe<void>();
	const disconnected = Deferred.makeUnsafe<void>();
	let blockNext = false;
	const { ownership, port, repository, server } = await createMcpHarness(async (effect) => {
		if (!blockNext) return Effect.runPromise(effect);
		blockNext = false;
		Effect.runSync(Deferred.succeed(entered, undefined));
		await Effect.runPromise(Deferred.await(release));
		try {
			return await Effect.runPromise(effect);
		} finally {
			Effect.runSync(Deferred.succeed(settled, undefined));
		}
	});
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
	const client = await connectMcpClient(port);
	await client.listTools();
	const abort = new AbortController();
	server.once("request", (_request, response) => {
		response.once("close", () => Effect.runSync(Deferred.succeed(disconnected, undefined)));
	});
	blockNext = true;
	const result = client
		.callTool(
			{
				name: "project",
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
		expect(await result).toBe("aborted");
		await Effect.runPromise(Deferred.await(disconnected));
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
	}
	await Effect.runPromise(Deferred.await(settled));
	const next = await client.callTool({
		name: "project",
		arguments: {},
	});
	expect(next.isError).not.toBe(true);
	expect(next.content).toMatchObject([
		{
			type: "text",
			text: expect.stringContaining(`Project ID: ${project.projectId}`),
		},
	]);
});

it("retains authoring commit and invalidation settlement after client disconnect", async () => {
	const committed = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const published = Deferred.makeUnsafe<string>();
	const notifyFn = vi.fn((projectId: string) => {
		Effect.runSync(Deferred.succeed(published, projectId));
	});
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	const replaceConfigFx = repository.replaceConfigFx;
	let interrupted = false;
	const replace = vi.spyOn(repository, "replaceConfigFx").mockImplementation((input) =>
		replaceConfigFx(input).pipe(
			Effect.tap(() =>
				Deferred.succeed(committed, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				),
			),
			Effect.onInterrupt(() =>
				Effect.sync(() => {
					interrupted = true;
				}),
			),
		),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const abort = new AbortController();
	const call = client
		.callTool(
			{
				name: "edit_project",
				arguments: jsonToolInputFn({
					token: await readMcpProjectTokenFn(client),
					patch: {
						meta: {
							title: "Committed after disconnect",
							defaultSpaceSize: project.config.meta.defaultSpaceSize,
						},
					},
				}),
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
		await Effect.runPromise(Deferred.await(committed));
		abort.abort();
		expect(await call).toBe("aborted");
		expect(notifyFn).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
	}
	expect(await Effect.runPromise(Deferred.await(published))).toBe(project.projectId);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.meta.title).toBe("Committed after disconnect");
	expect(saved?.revision).toBeGreaterThan(project.revision);
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect(interrupted).toBe(false);
	replace.mockRestore();
});
