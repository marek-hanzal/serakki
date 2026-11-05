import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { timeConditions } from "~test/condition/support/timeConditions";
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
	config.spaces = [
		{
			conditions: [],

			atmosphereUid: "atmosphere:default",
			mask: [
				{
					x: 1,
					y: 0,
				},
			],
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

it("rejects invalid Space creation before publication", async () => {
	const { client, readFn, notifyFn } = await openProjectFn();
	const water = {
		x: 0,
		y: 0,
		itemUid: "water",
	};
	const behavior = {
		origin: {
			x: 0,
			y: 0,
		},
		conditions: timeConditions.conditions,

		interval: {
			intervalMs: 100,
			lines: [
				{
					line: {
						uid: "mcp-space-line:interval",
						title: "Rain",
						input: [
							{
								type: "materials",
								mode: "consume",
								query: {
									selector: {
										type: "item",
										itemUid: "water",
									},
									distance: "any",
								},
								quantity: 1,
							},
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "item",
													itemUid: "water",
													quantity: {
														min: 1,
														max: 1,
													},
												},
											],
										},
									],
								},
							],
						},
					},
					weight: 1,
				},
			],
		},
		lifetime: {
			durationMs: 500,
			lines: [
				{
					line: {
						uid: "mcp-space-line:lifetime:2",
						title: "Rain",
						input: [
							{
								type: "materials",
								mode: "consume",
								query: {
									selector: {
										type: "item",
										itemUid: "water",
									},
									distance: "any",
								},
								quantity: 1,
							},
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "item",
													itemUid: "water",
													quantity: {
														min: 1,
														max: 1,
													},
												},
											],
										},
									],
								},
							],
						},
					},
					weight: 2,
				},
			],
		},
		reactions: [
			{
				uid: "rain",
				title: "Rain",
				conditionUid: "condition:daytime",
				lines: [
					{
						line: {
							uid: "mcp-space-line",
							title: "Rain",
							input: [
								{
									type: "materials",
									mode: "consume",
									query: {
										selector: {
											type: "item",
											itemUid: "water",
										},
										distance: "any",
									},
									quantity: 1,
								},
							],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "item",
														subject: "item",
														itemUid: "water",
														quantity: {
															min: 1,
															max: 1,
														},
													},
												],
											},
										],
									},
								],
							},
						},
						weight: 3,
					},
				],
			},
		],
	};
	const cases = [
		{
			fields: {
				width: 2,
				height: 2,
				mask: [
					{
						x: 1,
						y: 1,
					},
				],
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
				mask: [
					{
						x: 0,
						y: 0,
					},
				],
				board: [
					{
						...water,
						itemUid: "water",
					},
				],
			},
		},
		{
			fields: {
				...behavior,
				board: [],
			},
			saved: true,
		},
		{
			fields: {
				...behavior,
				lines: [
					{
						uid: "invalid-self",
						title: "Invalid",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
		},
		{
			fields: {
				...behavior,

				interval: {
					intervalMs: 100,
					lines: [
						{
							line: {
								uid: "timer",
								title: "Timer",
								input: [],
							},
							available: "missing-condition",
							weight: 1,
						},
					],
				},
				lifetime: undefined,
				reactions: undefined,
			},
		},
	];
	let writes = 0;
	for (const [index, scenario] of cases.entries()) {
		const before = await readFn();
		const input = {
			revision: before.revision,
			atmosphereUid: "atmosphere:default",
			mask: [],
			title: `Created ${index}`,
			...scenario.fields,
		};
		const result = await client.callTool({
			name: "create_space",
			arguments: jsonToolInputFn(input),
		});
		const after = await readFn();
		if (scenario.saved) {
			writes += 1;
			expect(result.isError, textFn(result)).not.toBe(true);
			expect(after.revision).toBeGreaterThan(before.revision);
			expect(
				after.config.spaces!.find((template) => template.title === input.title),
			).toMatchObject({
				width: scenario.fields.width ?? before.config.meta.board.width,
				height: scenario.fields.height ?? before.config.meta.board.height,
				board: scenario.fields.board ?? [],
				mask: scenario.fields.mask ?? [],
			});
			if ("lines" in scenario.fields)
				expect(
					after.config.spaces.find((space) => space.title === input.title),
				).toMatchObject(behavior);
		} else {
			expect(result.isError).toBe(true);
			expect(after).toEqual(before);
		}
		expect(notifyFn).toHaveBeenCalledTimes(writes);
	}
});

it("validates omitted dimensions and retained cells in the complete Space edit candidate", async () => {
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
			spaceUid: "initial",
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
			expect(after.config.spaces![0]).toEqual({
				...before.config.spaces![0],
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
