import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const openProjectFn = async (config = studioTestPayload.config) => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: studioTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readFn = () => Effect.runPromise(repository.readProjectFx(project.projectId));
	return {
		client,
		project,
		readFn,
		notifyFn,
	};
};

const textFn = (result: { content: unknown }) => {
	if (!Array.isArray(result.content) || result.content[0]?.type !== "text")
		throw new Error("Expected MCP text content.");
	const text = result.content[0].text;
	if (typeof text !== "string") throw new Error("Expected MCP text.");
	return text;
};

it("authors a reusable atmosphere and masked Space through HTTP without replacing peers or start assignments", async () => {
	const source = structuredClone(studioTestPayload.config);
	source.items.stone = {
		...source.items.water!,
		uid: "stone",
		title: "Stone",
	};
	const { client, project, readFn, notifyFn } = await openProjectFn(source);
	const atmosphereCreated = await client.callTool({
		name: "create_atmosphere",
		arguments: jsonToolInputFn({
			token: await readMcpProjectTokenFn(client),
			title: "MCP outdoors",
		}),
	});
	const atmosphereReceipt = atmosphereCreated.structuredContent;
	if (
		!isMatching(
			{
				status: "success",
				atmosphereUid: P.string,
			},
			atmosphereReceipt,
		)
	)
		throw new Error(
			`Missing Atmosphere creation receipt: ${JSON.stringify(atmosphereCreated)}`,
		);
	const { atmosphereUid } = atmosphereReceipt;
	const input = {
		token: readMcpReceiptTokenFn(atmosphereCreated),
		title: "MCP grove",
		width: 3,
		height: 2,
		mask: [
			{
				x: 2,
				y: 0,
			},
		],
		atmosphereUid,
	};
	const created = await client.callTool({
		name: "create_space",
		arguments: jsonToolInputFn(input),
	});
	const spaceReceipt = created.structuredContent;
	if (
		!isMatching(
			{
				status: "success",
				spaceUid: P.string,
			},
			spaceReceipt,
		)
	)
		throw new Error(`Missing Space creation receipt: ${JSON.stringify(created)}`);
	const { spaceUid } = spaceReceipt;
	const createdSpace = await client.callTool({
		name: "space_read",
		arguments: {
			spaceUid,
			format: "json",
		},
	});
	const afterCreation = (await readFn())!;
	const atmosphere = afterCreation.config.atmospheres.find(
		(entry) => entry.uid === atmosphereUid,
	)!;
	const template = afterCreation.config.spaces!.find((entry) => entry.uid === spaceUid)!;
	expect(atmosphere.title).toBe("MCP outdoors");
	expect(template.atmosphereUid).toBe(atmosphereUid);
	expect(createdSpace.isError, JSON.stringify(createdSpace)).not.toBe(true);
	const atmosphereEdited = await client.callTool({
		name: "edit_atmosphere",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(created),
			atmosphereUid,
			title: "Grove atmosphere",
		}),
	});
	expect(atmosphereEdited.isError, textFn(atmosphereEdited)).not.toBe(true);
	const edited = await client.callTool({
		name: "edit_space",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(atmosphereEdited),
			spaceUid: template.uid,
			patch: {
				title: "Renamed grove",
				width: 3,
				board: [
					{
						x: 0,
						y: 0,
						itemUid: "water",
					},
				],
			},
		}),
	});
	expect(edited.isError, textFn(edited)).not.toBe(true);
	const changed = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(edited),
			spaceUid: template.uid,
			changes: [
				{
					type: "place",
					x: 1,
					y: 0,
					itemUid: "water",
				},
				{
					type: "move",
					from: {
						x: 0,
						y: 0,
					},
					to: {
						x: 2,
						y: 1,
					},
				},
				{
					type: "replace",
					x: 2,
					y: 1,
					itemUid: "stone",
				},
				{
					type: "remove",
					x: 1,
					y: 0,
				},
			],
		}),
	});
	expect(changed.isError, textFn(changed)).not.toBe(true);
	const saved = (await readFn())!;
	const canonical = {
		...template,
		title: "Renamed grove",
		width: 3,
		board: [
			{
				x: 2,
				y: 1,
				itemUid: "stone",
			},
		],
	};
	expect(saved.config).toEqual({
		...project.config,
		atmospheres: [
			...project.config.atmospheres,
			{
				...atmosphere,
				title: "Grove atmosphere",
			},
		],
		spaces: [
			...project.config.spaces!,
			canonical,
		],
	});
	const config = await client.callTool({
		name: "space_read",
		arguments: {
			format: "json",
			spaceUid: template.uid,
		},
	});
	expect(JSON.parse(textFn(config))).toEqual({
		token: readMcpReceiptTokenFn(changed),
		space: canonical,
	});
	const atmosphereRead = await client.callTool({
		name: "atmosphere_read",
		arguments: {
			atmosphereUid: atmosphere.uid,
			format: "text",
		},
	});
	expect(textFn(atmosphereRead)).toContain("Grove atmosphere");
	expect(textFn(atmosphereRead)).toContain(template.uid);
	const blocked = await client.callTool({
		name: "delete_atmosphere",
		arguments: {
			token: readMcpReceiptTokenFn(changed),
			atmosphereUid: atmosphere.uid,
		},
	});
	expect(blocked.isError).toBe(true);
	expect(await readFn()).toEqual(saved);
	const deleted = await client.callTool({
		name: "delete_space",
		arguments: {
			token: readMcpReceiptTokenFn(changed),
			spaceUid: template.uid,
		},
	});
	expect(deleted.isError, textFn(deleted)).not.toBe(true);
	const atmosphereDeleted = await client.callTool({
		name: "delete_atmosphere",
		arguments: {
			token: readMcpReceiptTokenFn(deleted),
			atmosphereUid: atmosphere.uid,
		},
	});
	expect(atmosphereDeleted.isError, textFn(atmosphereDeleted)).not.toBe(true);
	expect((await readFn())!.config).toEqual(project.config);
	expect(notifyFn).toHaveBeenCalledTimes(7);
});

it("rejects invalid ordered cell batches and a stale edit without partial publication", async () => {
	const source = structuredClone(studioTestPayload.config);
	const itemTitle = "Water\n- A = Water [item:water] @ (1,0)\n- A = Water";
	const spaceTitle = "Initial\nSpace";
	source.items.water!.title = itemTitle;
	source.spaces[0] = {
		...source.spaces[0]!,
		title: spaceTitle,
		width: 3,
		mask: [
			{
				x: 2,
				y: 0,
			},
		],
	};
	const { client, project, readFn, notifyFn } = await openProjectFn(source);
	const token = await readMcpProjectTokenFn(client);
	const spaceUid = project.config.spaces![0]!.uid;
	const textRead = await client.callTool({
		name: "space_read",
		arguments: {
			spaceUid,
			format: "text",
		},
	});
	const jsonRead = await client.callTool({
		name: "space_read",
		arguments: {
			spaceUid,
			format: "json",
		},
	});
	expect(textRead.isError, textFn(textRead)).not.toBe(true);
	expect(jsonRead.isError, textFn(jsonRead)).not.toBe(true);
	expect(textFn(textRead)).toContain(`Space: ${JSON.stringify(spaceTitle)} [${spaceUid}]`);
	const placements = [
		...textFn(textRead).matchAll(/^- A = .*\[item:(.+)\] @ \((\d+),(\d+)\)$/gm),
	].map(([, itemUid, x, y]) => ({
		itemUid,
		x: Number(x),
		y: Number(y),
	}));
	expect(placements).toEqual([
		{
			itemUid: "water",
			x: 0,
			y: 0,
		},
	]);
	expect(JSON.parse(textFn(jsonRead)).space.board).toEqual(placements);
	const malformed = await client.callTool({
		name: "edit_space_cells",
		arguments: {
			input: '{"changes":',
		},
	});
	expect(malformed.isError).toBe(true);
	expect(malformed.structuredContent).toEqual({
		code: "INVALID_JSON",
		issues: [],
		omittedIssues: 0,
	});
	expect(await readMcpProjectTokenFn(client)).toBe(token);

	const invalidInput = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			token,
			spaceUid,
			changes: [
				{
					type: "remove",
					["x".repeat(8192)]: true,
					"unexpected/key": true,
				},
				...Array.from(
					{
						length: 10,
					},
					() => ({
						type: "remove",
					}),
				),
			],
		}),
	});
	expect(invalidInput.isError).toBe(true);
	expect(textFn(invalidInput)).toContain('["changes",0,"unexpected/key"]');
	const longField = "x".repeat(600);
	const longInput = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			token,
			spaceUid,
			changes: [
				{
					type: "remove",
					x: 0,
					y: 0,
					[longField]: true,
				},
			],
		}),
	});
	expect(longInput.isError).toBe(true);
	expect(textFn(longInput)).toBe("Invalid tool input. 1 more validation issue(s).");
	expect(longInput.structuredContent).toMatchObject({
		issues: [
			{
				path: [
					"changes",
					0,
					longField,
				],
			},
		],
	});
	expect(invalidInput.structuredContent).toMatchObject({
		code: "INVALID_TOOL_INPUT",
		omittedIssues: 4,
	});
	expect(invalidInput.structuredContent).toHaveProperty("issues.length", 20);
	expect(invalidInput.structuredContent).toHaveProperty(
		"issues",
		expect.arrayContaining([
			{
				path: [
					"changes",
					0,
					"unexpected/key",
				],
				message: "Unrecognized key",
			},
			expect.objectContaining({
				path: [
					"changes",
					9,
					"x",
				],
				message: expect.any(String),
			}),
		]),
	);
	expect(await readMcpProjectTokenFn(client)).toBe(token);
	expect(await readFn()).toEqual(project);

	const invalidChanges = [
		{
			type: "place",
			x: 1,
			y: 1,
			itemUid: "constructor",
		},
		{
			type: "place",
			x: 2,
			y: 0,
			itemUid: "water",
		},
		{
			type: "move",
			from: {
				x: 1,
				y: 0,
			},
			to: {
				x: 0,
				y: 0,
			},
		},
		{
			type: "remove",
			x: 1,
			y: 1,
		},
	];
	for (const invalid of invalidChanges) {
		const result = await client.callTool({
			name: "edit_space_cells",
			arguments: jsonToolInputFn({
				token,
				spaceUid,
				changes: [
					{
						type: "place",
						x: 1,
						y: 0,
						itemUid: "water",
					},
					invalid,
				],
			}),
		});
		expect(result.isError, JSON.stringify(invalid)).toBe(true);
		expect(await readFn()).toEqual(project);
	}
	expect(notifyFn).not.toHaveBeenCalled();
	const readRegionFn = () =>
		client.callTool({
			name: "space_read",
			arguments: {
				spaceUid,
				format: "text",
				region: {
					x: 1,
					y: 0,
					width: 2,
					height: 2,
				},
			},
		});
	const regional = await readRegionFn();
	expect(regional.isError, textFn(regional)).not.toBe(true);
	const regionText = textFn(regional);
	expect(regionText).toContain("Occupied: 0 / 3\nFree: 3");
	expect(regionText).toContain("x  1 2\ny\n0  . #\n1  . .");
	expect(regionText).not.toContain("[item:water]");
	const regionToken = /^Token: (.+)$/m.exec(regionText)?.[1];
	expect(regionToken).toBe(token);
	const moved = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			token: regionToken,
			spaceUid,
			changes: [
				{
					type: "move",
					from: {
						x: 0,
						y: 0,
					},
					to: {
						x: 1,
						y: 1,
					},
				},
			],
		}),
	});
	expect(moved.isError, textFn(moved)).not.toBe(true);
	const afterMove = (await readFn())!;
	expect(afterMove.config.spaces?.[0]?.board).toEqual([
		{
			x: 1,
			y: 1,
			itemUid: "water",
		},
	]);
	const updatedRegion = await readRegionFn();
	expect(updatedRegion.isError, textFn(updatedRegion)).not.toBe(true);
	expect(textFn(updatedRegion)).toContain(
		`- A = ${JSON.stringify(itemTitle)} [item:water] @ (1,1)`,
	);
	const stale = await client.callTool({
		name: "edit_space",
		arguments: jsonToolInputFn({
			spaceUid,
			token,
			patch: {
				title: "Stale title",
			},
		}),
	});
	expect(stale.isError).toBe(true);
	expect(await readFn()).toEqual(afterMove);
	expect(notifyFn).toHaveBeenCalledTimes(1);
});
