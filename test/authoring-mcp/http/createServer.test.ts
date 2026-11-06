import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("serves the active project for writes and clears only the matching context", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const { config, resources } = studioTestPayload;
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
			resources,
		}),
	);
	ownership.setProjectContextFn("project-context");
	ownership.clearProjectContextFn("another-project");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const summary = await client.callTool({
		name: "project",
		arguments: {},
	});
	expect(summary.isError).not.toBe(true);
	const project = summary.structuredContent;
	if (
		!isMatching(
			{
				projectId: P.string,
				token: P.string,
			},
			project,
		)
	)
		throw new Error("Missing structured project identity and token.");
	expect(project.projectId).toBe("project-context");
	const renamed = await client.callTool({
		name: "rename_item",
		arguments: {
			itemUid: "water",
			title: "Still water",
			token: project.token,
		},
	});
	const nextToken = readMcpReceiptTokenFn(renamed);
	expect(nextToken).not.toBe(project.token);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.itemById.get("water")?.title).toBe("Still water");

	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	const summaryText = summary.content
		.filter((entry) => entry.type === "text")
		.map((entry) => entry.text)
		.join("\n");
	expect(root).not.toBeNull();
	expect(summaryText).toContain(`Project ID: ${project.projectId}\nSource root: ${root}\n`);
	expect(summaryText).toContain(`Token: ${project.token}\n`);
	expect(
		toolJsonFn(
			await client.callTool({
				name: "project_json",
				arguments: {},
			}),
		),
	).toMatchObject({
		projectId: project.projectId,
		token: nextToken,
	});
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
