import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { toolTextFn } from "./graphQuery.test/fixture";
import {
	JobTestUids as U,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("preserves an exact Item UID and numeric path segments across MCP diagnostics and rejected writes", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const config = createJobTestConfig();
	const { [U.forge]: forge, ...items } = config.items;
	const ownerUid = 6001;
	const production = forge.production;
	if (production === undefined) throw new Error("Missing Production fixture.");
	const spaceUid = U.initial;
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: {
				...config,
				items: {
					...items,
					[ownerUid]: {
						...forge,
						uid: ownerUid,
						ui: "action",
						production: {
							...production,
							lines: production.lines.map((line) => ({
								...line,
								outcome: {
									type: "sequence",
									outcome: [
										{
											type: "space-reset",
											spaceUid,
										},
									],
								},
							})),
						},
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
		token: await readMcpProjectTokenFn(client),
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
			token: await readMcpProjectTokenFn(client),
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
		token: await readMcpProjectTokenFn(client),
		references: [],
	});
	const spacePath = [
		"items",
		String(ownerUid),
		"production",
		"lines",
		0,
		"outcome",
		"outcome",
		0,
		"spaceUid",
	];
	const space = await client.callTool({
		name: "space_read",
		arguments: {
			format: "text",
			spaceUid,
		},
	});
	expect(toolTextFn(space)).toContain(JSON.stringify(spacePath));
	const token = await readMcpProjectTokenFn(client);
	const deletion = await client.callTool({
		name: "delete_space",
		arguments: {
			spaceUid,
			token,
		},
	});
	expect(deletion.isError).toBe(true);
	expect(deletion.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining(JSON.stringify(spacePath)),
	});
	const edit = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			itemUid: ownerUid,
			token,
			patch: {
				artwork: {
					...forge.artwork,
					materialUid: 999991,
				},
			},
		}),
	});
	expect(edit.isError).toBe(true);
	expect(edit.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining(
			JSON.stringify([
				"items",
				String(ownerUid),
				"artwork",
				"materialUid",
			]),
		),
	});
	expect(await readMcpProjectTokenFn(client)).toBe(token);
});
