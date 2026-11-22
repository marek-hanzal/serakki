// long-file: 500 lines; one MCP Space authoring owner: the accepted Atmosphere and Space chain and the rejected cell and edit batches share one project fixture.
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it, vi } from "vitest";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const openProjectFn = async (config: typeof studioTestPayload.config) => {
	const notifyFn = vi.fn();
	const { client, project, repository, token } = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		project: {
			config,
			resources: studioTestPayload.resources,
		},
	});
	const readFn = async () => {
		const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
		if (saved === null) throw new Error("Missing Space project.");
		return saved;
	};
	return {
		client,
		project,
		readFn,
		notifyFn,
		token,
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
	source.items[6001] = {
		...source.items[U.water]!,
		uid: 6001,
		title: "Stone",
		conditions: source.items[U.water]!.conditions.map((condition, index) => ({
			...condition,
			uid: 6101 + index,
			root:
				condition.root.type === "group"
					? {
							...condition.root,
							uid: 6201 + index,
						}
					: condition.root,
		})),
	};
	const { client, project, readFn, notifyFn, token } = await openProjectFn(source);
	const atmosphereCreated = await client.callTool({
		name: "create_atmosphere",
		arguments: jsonToolInputFn({
			token,
			title: "MCP outdoors",
		}),
	});
	const atmosphereReceipt = atmosphereCreated.structuredContent;
	if (
		!isMatching(
			{
				status: "success",
				atmosphereUid: P.number,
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
				spaceUid: P.number,
			},
			spaceReceipt,
		)
	)
		throw new Error(`Missing Space creation receipt: ${JSON.stringify(created)}`);
	const { spaceUid } = spaceReceipt;
	const edited = await client.callTool({
		name: "edit_space",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(created),
			spaceUid,
			patch: {
				title: "Renamed grove",
				description: "Shady trees.",
				width: 3,
				board: [
					{
						x: 0,
						y: 0,
						itemUid: U.water,
					},
				],
			},
		}),
	});
	expect(edited.isError, textFn(edited)).not.toBe(true);
	const described = (await readFn()).config.spaces.find(({ uid }) => uid === spaceUid);
	expect(described?.description).toBe("Shady trees.");
	const cleared = await client.callTool({
		name: "edit_space",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(edited),
			spaceUid,
			patch: {
				description: null,
			},
		}),
	});
	expect(cleared.isError, textFn(cleared)).not.toBe(true);
	const changed = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(cleared),
			spaceUid,
			changes: [
				{
					type: "place",
					x: 1,
					y: 0,
					itemUid: U.water,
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
					itemUid: 6001,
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
	const saved = await readFn();
	const canonical = saved.config.spaces.find(({ uid }) => uid === spaceUid);
	expect(canonical === undefined || Object.hasOwn(canonical, "description")).toBe(false);
	expect(canonical).toMatchObject({
		title: "Renamed grove",
		atmosphereUid,
		width: 3,
		height: 2,
		mask: input.mask,
		board: [
			{
				x: 2,
				y: 1,
				itemUid: 6001,
			},
		],
	});
	expect(saved.config).toEqual({
		...project.config,
		atmospheres: [
			...project.config.atmospheres,
			expect.objectContaining({
				uid: atmosphereUid,
				title: "MCP outdoors",
			}),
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
			spaceUid,
		},
	});
	expect(JSON.parse(textFn(config))).toEqual({
		token: readMcpReceiptTokenFn(changed),
		space: canonical,
	});
	const blocked = await client.callTool({
		name: "delete_atmosphere",
		arguments: {
			token: readMcpReceiptTokenFn(changed),
			atmosphereUid,
		},
	});
	expect(blocked.isError).toBe(true);
	expect(await readFn()).toEqual(saved);
	const deleted = await client.callTool({
		name: "delete_space",
		arguments: {
			token: readMcpReceiptTokenFn(changed),
			spaceUid,
		},
	});
	expect(deleted.isError, textFn(deleted)).not.toBe(true);
	const atmosphereDeleted = await client.callTool({
		name: "delete_atmosphere",
		arguments: {
			token: readMcpReceiptTokenFn(deleted),
			atmosphereUid,
		},
	});
	expect(atmosphereDeleted.isError, textFn(atmosphereDeleted)).not.toBe(true);
	expect((await readFn()).config).toEqual(project.config);
	expect(notifyFn).toHaveBeenCalledTimes(7);
});

it("rejects invalid ordered cell batches and Space edits outside the complete candidate without partial publication", async () => {
	const source = structuredClone(studioTestPayload.config);
	const itemTitle = "Water\n- A = Water [item:water] @ (1,0)\n- A = Water";
	source.items[U.water]!.title = itemTitle;
	source.spaces[0] = {
		...source.spaces[0]!,
		width: 3,
		mask: [
			{
				x: 2,
				y: 0,
			},
		],
	};
	const { client, project, readFn, notifyFn, token } = await openProjectFn(source);
	const spaceUid = project.config.spaces![0]!.uid;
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
			itemUid: 999991,
		},
		{
			type: "place",
			x: 2,
			y: 0,
			itemUid: U.water,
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
						itemUid: U.water,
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
	expect(regionText).not.toContain(`[item:${U.water}]`);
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
	const afterMove = await readFn();
	expect(afterMove.config.spaces?.[0]?.board).toEqual([
		{
			x: 1,
			y: 1,
			itemUid: U.water,
		},
	]);
	const updatedRegion = await readRegionFn();
	expect(updatedRegion.isError, textFn(updatedRegion)).not.toBe(true);
	expect(textFn(updatedRegion)).toContain(
		`- A = ${JSON.stringify(itemTitle)} [item:${U.water}] @ (1,1)`,
	);

	// Omitted dimensions and retained cells are validated in the complete Space candidate.
	const water = {
		x: 0,
		y: 0,
		itemUid: U.water,
	};
	const editSpaceFn = (patch: Record<string, unknown>) =>
		client.callTool({
			name: "edit_space",
			arguments: jsonToolInputFn({
				token: readMcpReceiptTokenFn(moved),
				spaceUid,
				patch,
			}),
		});
	for (const patch of [
		{
			board: [
				{
					...water,
					x: 3,
				},
			],
		},
		{
			width: 1,
		},
	]) {
		expect((await editSpaceFn(patch)).isError, JSON.stringify(patch)).toBe(true);
		expect(await readFn()).toEqual(afterMove);
	}
	const patch = {
		width: 1,
		height: 1,
		board: [
			water,
		],
	};
	const resized = await editSpaceFn(patch);
	expect(resized.isError, textFn(resized)).not.toBe(true);
	expect(serializeGameConfigFn((await readFn()).config).spaces[0]).toEqual({
		...serializeGameConfigFn(afterMove.config).spaces[0],
		...patch,
		mask: [],
	});
	expect(notifyFn).toHaveBeenCalledTimes(2);
});
