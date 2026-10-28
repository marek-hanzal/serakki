import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const textFn = (result: { content: unknown }) => {
	const blocks = z
		.array(
			z.object({
				type: z.literal("text"),
				text: z.string(),
			}),
		)
		.parse(result.content);
	return blocks.map((block) => block.text).join("\n");
};

const openProjectFn = async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = structuredClone(studioTestPayload.config);
	config.items.stone = {
		...config.items.water!,
		uid: "stone",
		title: "Stone",
	};
	config.templates = [
		{
			atmosphereUid: "atmosphere:default",
			uid: "initial",
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					x: 1,
					y: 1,
					itemUid: "water",
				},
			],
		},
	];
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
	const readFn = async () => {
		const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
		if (saved === null) throw new Error("Missing test project.");
		return saved;
	};

	return {
		client,
		readFn,
		notifyFn,
	};
};

it("rejects invalid Template creation before publication", async () => {
	const { client, readFn, notifyFn } = await openProjectFn();
	const water = {
		x: 0,
		y: 0,
		itemUid: "water",
	};
	const cases = [
		{
			fields: {
				width: 2,
				height: 2,
				board: [
					water,
				],
			},
			saved: true,
		},
		{
			fields: {
				board: [
					water,
					{
						...water,
						itemUid: "stone",
					},
				],
			},
		},
		{
			fields: {
				board: [
					{
						...water,
						x: (await readFn()).config.meta.board.width,
					},
				],
			},
		},
		{
			fields: {
				board: [
					{
						...water,
						itemUid: "missing",
					},
				],
			},
		},
	];
	let writes = 0;
	for (const [index, scenario] of cases.entries()) {
		const before = await readFn();
		const input = {
			revision: before.revision,
			atmosphereUid: "atmosphere:default",
			title: `Created ${index}`,
			...scenario.fields,
		};
		const result = await client.callTool({
			name: "create_template",
			arguments: jsonToolInputFn(input),
		});
		const after = await readFn();
		if (scenario.saved) {
			writes += 1;
			expect(result.isError, textFn(result)).not.toBe(true);
			expect(after.revision).toBeGreaterThan(before.revision);
			expect(
				after.config.templates!.find((template) => template.title === input.title),
			).toMatchObject({
				width: scenario.fields.width ?? before.config.meta.board.width,
				height: scenario.fields.height ?? before.config.meta.board.height,
				board: scenario.fields.board ?? [],
			});
		} else {
			expect(result.isError).toBe(true);
			expect(after).toEqual(before);
		}
		expect(notifyFn).toHaveBeenCalledTimes(writes);
	}
});

it("validates omitted dimensions and retained cells in the complete Template edit candidate", async () => {
	const { client, readFn, notifyFn } = await openProjectFn();
	const water = {
		x: 0,
		y: 0,
		itemUid: "water",
	};
	const cases = [
		{
			patch: {
				board: [
					{
						...water,
						x: 2,
					},
				],
			},
		},
		{
			patch: {
				width: 1,
			},
		},
		{
			patch: {
				width: 1,
				height: 1,
				board: [
					water,
				],
			},
			saved: true,
		},
	];
	let writes = 0;
	for (const scenario of cases) {
		const before = await readFn();
		const input = {
			revision: before.revision,
			templateUid: "initial",
			patch: scenario.patch,
		};
		const result = await client.callTool({
			name: "edit_template",
			arguments: jsonToolInputFn(input),
		});
		const after = await readFn();
		if (scenario.saved) {
			writes += 1;
			expect(result.isError, textFn(result)).not.toBe(true);
			expect(after.revision).toBeGreaterThan(before.revision);
			expect(after.config.templates![0]).toEqual({
				...before.config.templates![0],
				...scenario.patch,
			});
		} else {
			expect(result.isError).toBe(true);
			expect(after).toEqual(before);
		}
		expect(notifyFn).toHaveBeenCalledTimes(writes);
	}
});
