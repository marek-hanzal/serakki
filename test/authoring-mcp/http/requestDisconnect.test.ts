import { Deferred, Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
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
			config: editorTestConfig,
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
