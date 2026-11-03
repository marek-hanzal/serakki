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
		revision: number;
	}>(
		await client.callTool({
			name: "project_json",
			arguments: {},
		}),
	);
	expect(project.projectId).toBe("project-context");
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	const summary = await client.callTool({
		name: "project",
		arguments: {},
	});
	expect(summary.isError).not.toBe(true);
	const summaryText = summary.content
		.filter((entry) => entry.type === "text")
		.map((entry) => entry.text)
		.join("\n");
	expect(root).not.toBeNull();
	expect(summaryText).toContain(`Project ID: ${project.projectId}\nSource root: ${root}\n`);
	expect(summaryText).toContain(`Revision: ${project.revision}\n`);
	ownership.clearProjectContextFn("project-context");
	expect(
		(
			await client.callTool({
				name: "project",
				arguments: {},
			})
		).isError,
	).toBe(true);
	expect(
		(
			await client.callTool({
				name: "project_json",
				arguments: {},
			})
		).isError,
	).toBe(true);
});
