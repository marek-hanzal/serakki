import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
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
	config.spaces = [
		{
			atmosphereUid: U.atmosphere,
			mask: [
				{
					x: 1,
					y: 0,
				},
			],
			uid: U.initial,
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					x: 1,
					y: 1,
					itemUid: U.water,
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

it("validates omitted dimensions and retained cells in the complete Space edit candidate", async () => {
	const { client, readFn, notifyFn } = await openProjectFn();
	const water = {
		x: 0,
		y: 0,
		itemUid: U.water,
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
			token: await readMcpProjectTokenFn(client),
			spaceUid: U.initial,
			patch: scenario.patch,
		};
		const result = await client.callTool({
			name: "edit_space",
			arguments: jsonToolInputFn(input),
		});
		const after = await readFn();
		if (scenario.saved) {
			writes += 1;
			expect(result.isError, textFn(result)).not.toBe(true);
			expect(after.revision).toBeGreaterThan(before.revision);
			expect(serializeGameConfigFn(after.config).spaces[0]).toEqual({
				...serializeGameConfigFn(before.config).spaces[0],
				...scenario.patch,
				mask: [],
			});
		} else {
			expect(result.isError).toBe(true);
			expect(after).toEqual(before);
		}
		expect(notifyFn).toHaveBeenCalledTimes(writes);
	}
});
