import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { toolTextFn } from "./support/toolText";
import {
	JobTestUids as U,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("preserves an exact Item UID and numeric path segments across MCP diagnostics and rejected writes", async () => {
	const config = createJobTestConfig();
	const { [U.forge]: forge, ...items } = config.items;
	const ownerUid = 6001;
	const { client, project, repository, token } = await createMcpHarness({
		project: {
			config: {
				...config,
				items: {
					...items,
					[ownerUid]: {
						...forge,
						uid: ownerUid,
						ui: "action",
					},
				},
			},
			resources: jobTestResources,
		},
	});
	const result = await client.callTool({
		name: "item_delete_impact",
		arguments: {
			itemUid: U.water,
		},
	});
	const path = [
		"items",
		String(ownerUid),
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
		token,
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

	expect(toolTextFn(result)).toContain("Action requires exactly one Production recipe.");
	const rejectedDelete = await client.callTool({
		name: "delete_item",
		arguments: {
			itemUid: U.water,
			force: true,
			token,
		},
	});
	expect(rejectedDelete.isError).toBe(true);
	expect(rejectedDelete.content).toContainEqual({
		type: "text",
		text: expect.stringContaining("Action requires exactly one Production recipe."),
	});
	const retained = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(retained?.revision).toBe(project.revision);
	expect(retained?.config.itemById.has(U.water)).toBe(true);
	expect(retained?.config.itemById.get(ownerUid)?.ui).toBe("action");

	const unreferenced = await client.callTool({
		name: "item_delete_impact",
		arguments: {
			itemUid: ownerUid,
		},
	});
	expect(unreferenced.isError).not.toBe(true);
	expect(unreferenced.structuredContent).toEqual({
		token,
		references: [],
	});
});
