import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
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
		arguments: {
			revision: project.revision,
			title: "MCP outdoors",
		},
	});
	expect(atmosphereCreated.isError, textFn(atmosphereCreated)).not.toBe(true);
	let saved = (await readFn())!;
	const atmosphere = saved.config.atmospheres.find((entry) => entry.title === "MCP outdoors")!;
	const atmosphereEdited = await client.callTool({
		name: "edit_atmosphere",
		arguments: {
			revision: saved.revision,
			atmosphereUid: atmosphere.uid,
			title: "Grove atmosphere",
		},
	});
	expect(atmosphereEdited.isError, textFn(atmosphereEdited)).not.toBe(true);
	saved = (await readFn())!;
	const input = {
		revision: saved.revision,
		title: "MCP grove",
		width: 3,
		height: 2,
		mask: [
			{
				x: 2,
				y: 0,
			},
		],
		atmosphereUid: atmosphere.uid,
	};
	const created = await client.callTool({
		name: "create_space",
		arguments: jsonToolInputFn(input),
	});
	expect(created.isError, textFn(created)).not.toBe(true);
	saved = (await readFn())!;
	const template = saved.config.spaces!.find((entry) => entry.title === input.title)!;
	expect(textFn(created)).toContain(template.uid);
	expect(textFn(created)).toContain(`Revision: ${saved.revision}`);
	const edited = await client.callTool({
		name: "edit_space",
		arguments: jsonToolInputFn({
			revision: saved.revision,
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
	saved = (await readFn())!;
	const changed = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			revision: saved.revision,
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
	saved = (await readFn())!;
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
		revision: saved.revision,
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
			revision: saved.revision,
			atmosphereUid: atmosphere.uid,
		},
	});
	expect(blocked.isError).toBe(true);
	expect(await readFn()).toEqual(saved);
	const deleted = await client.callTool({
		name: "delete_space",
		arguments: {
			revision: saved.revision,
			spaceUid: template.uid,
		},
	});
	expect(deleted.isError, textFn(deleted)).not.toBe(true);
	saved = (await readFn())!;
	const atmosphereDeleted = await client.callTool({
		name: "delete_atmosphere",
		arguments: {
			revision: saved.revision,
			atmosphereUid: atmosphere.uid,
		},
	});
	expect(atmosphereDeleted.isError, textFn(atmosphereDeleted)).not.toBe(true);
	expect((await readFn())!.config).toEqual(project.config);
	expect(notifyFn).toHaveBeenCalledTimes(7);
});

it("rejects invalid ordered cell batches and a stale edit without partial publication", async () => {
	const source = structuredClone(studioTestPayload.config);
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
	const { client, project, readFn, notifyFn } = await openProjectFn(source);
	const spaceUid = project.config.spaces![0]!.uid;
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
				revision: project.revision,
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
	const moved = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			revision: project.revision,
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
	const stale = await client.callTool({
		name: "edit_space",
		arguments: jsonToolInputFn({
			spaceUid,
			revision: project.revision,
			patch: {
				title: "Stale title",
			},
		}),
	});
	expect(stale.isError).toBe(true);
	expect(await readFn()).toEqual(afterMove);
	expect(notifyFn).toHaveBeenCalledTimes(1);
});
