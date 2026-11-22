import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { toolErrorFn, toolJsonFn } from "./support/toolText";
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
	const forceDeleteError = expect.stringContaining(
		"Action requires exactly one Production recipe.",
	);
	expect(toolJsonFn(result)).toEqual({
		token,
		itemUid: U.water,
		references: [
			{
				path,
				forceDeletable: true,
				message,
			},
		],
		forceDeleteError,
	});
	const rejectedDelete = await client.callTool({
		name: "delete_item",
		arguments: {
			itemUid: U.water,
			force: true,
			token,
		},
	});
	expect(toolErrorFn(rejectedDelete).message).toEqual(forceDeleteError);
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
	expect(toolJsonFn(unreferenced)).toEqual({
		token,
		itemUid: ownerUid,
		references: [],
	});
});
