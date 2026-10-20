import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { configFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects a project tool before context admission and advertises the client file parameter", async () => {
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const tools = await client.listTools();
	expect(tools.tools.find(({ name }) => name === "artwork_import")?._meta).toMatchObject({
		"openai/fileParams": [
			"file",
		],
	});
	expect(
		(
			await client.callTool({
				name: "project",
				arguments: {},
			})
		).isError,
	).toBe(true);
});

it("serves the active project and clears only the matching context", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const config = configFn({});
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...config,
				meta: {
					...config.meta,
					id: "project-context",
				},
			},
			resources: [],
		}),
	);
	ownership.setProjectContextFn("project-context");
	ownership.clearProjectContextFn("another-project");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const project = toolJsonFn<{
		projectId: string;
	}>(
		await client.callTool({
			name: "project_json",
			arguments: {},
		}),
	);
	expect(project.projectId).toBe("project-context");
	ownership.clearProjectContextFn("project-context");
	expect(
		(
			await client.callTool({
				name: "project_json",
				arguments: {},
			})
		).isError,
	).toBe(true);
});
