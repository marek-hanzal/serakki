import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { toolTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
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
	const { forge, ...items } = config.items;
	const ownerUid = "audit.forge/~stage";
	const production = forge.production;
	if (production === undefined) throw new Error("Missing Production fixture.");
	const spaceUid = "initial";
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: {
				...config,
				items: {
					...items,
					[ownerUid]: {
						...forge,
						uid: ownerUid,
						ui: "simple-production",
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
	const warningPath = [
		"items",
		ownerUid,
		"ui",
	];
	const validation = await client.callTool({
		name: "validate_project",
		arguments: {
			includeWarnings: true,
		},
	});
	expect(toolTextFn(validation)).toContain(`Path: ${JSON.stringify(warningPath)}`);
	const jsonValidation = await client.callTool({
		name: "validate_project",
		arguments: {
			includeWarnings: true,
			format: "json",
		},
	});
	expect(toolJsonFn(jsonValidation)).toMatchObject({
		diagnostics: expect.arrayContaining([
			expect.objectContaining({
				path: warningPath,
			}),
		]),
	});
	const advisories = await client.callTool({
		name: "item_diagnostics",
		arguments: {
			itemUid: ownerUid,
		},
	});
	expect(toolTextFn(advisories)).toContain(JSON.stringify(warningPath));

	const spacePath = [
		"items",
		ownerUid,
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
					materialUid: "missing-material",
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
				ownerUid,
				"artwork",
				"materialUid",
			]),
		),
	});
	expect(await readMcpProjectTokenFn(client)).toBe(token);
});
