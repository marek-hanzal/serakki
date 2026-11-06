import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("preserves exact reference path segments in the delete preview", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const config = createJobTestConfig();
	const { forge, ...items } = config.items;
	const ownerUid = "audit.forge/~stage";
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: {
				...config,
				items: {
					...items,
					[ownerUid]: {
						...forge,
						uid: ownerUid,
					},
				},
			},
			resources: jobTestResources,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "item_delete_impact",
		arguments: {
			itemUid: "water",
		},
	});
	const path = [
		"items",
		ownerUid,
		"production",
		"lines",
		0,
		"input",
		0,
		"query",
		"selector",
		"itemUid",
	];
	const message = "Selector references this item.";
	expect(result.isError).not.toBe(true);
	expect(result.structuredContent).toEqual({
		references: [
			{
				path,
				forceDeletable: true,
				message,
			},
		],
	});
	expect(result.content).toEqual([
		{
			type: "text",
			text: expect.stringContaining(
				`- [force cleanup] ${JSON.stringify(path)}: ${message}\n`,
			),
		},
	]);

	const unreferenced = await client.callTool({
		name: "item_delete_impact",
		arguments: {
			itemUid: ownerUid,
		},
	});
	expect(unreferenced.isError).not.toBe(true);
	expect(unreferenced.structuredContent).toEqual({
		references: [],
	});
});
