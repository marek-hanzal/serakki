import { timeConditions } from "~test/condition/support/timeConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readSpaceDeleteBlockerLocationFn } from "~/space-authoring/fn/readSpaceDeleteBlockerLocationFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { expect, it } from "vitest";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createLine,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("blocks deleting a generated-room space referenced by Production, interaction output and receiver transport", () => {
	const space = {
		type: "inventory",
		spaceUid: "interior",
	};
	const outcome = OutcomeTableSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "space",
								space,
							},
						],
					},
				],
			},
		],
	});
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		items: {
			A: {
				...timeConditions,
				...createProducerItem({
					id: "A",
				}),
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:test",
							line: createLine({
								uid: "line:production",
								outcome,
							}),
							runtimeMs: 0,
							default: false,
							ui: "default",
						},
					],
				},
				interactions: [
					{
						uid: "interaction:80cb8a8b7408a50a86cc8549",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: [
							{
								line: {
									uid: "interaction-line:80cb8a8b7408a50a86cc8549:dragged",
									title: "dragged Apply/Receive",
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
																type: "item",
																subject: "self",
																placement: "drop",
																destination:
																	typeof space === "object" &&
																	space.type === "inventory"
																		? {
																				...space,
																				owner: "interaction-target" as const,
																			}
																		: space,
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
						receiver: [
							{
								line: {
									uid: "interaction-line:80cb8a8b7408a50a86cc8549:target",
									title: "target Apply/Receive",
									input: [],
									outcome: outcome,
								},
								weight: 1,
							},
						],
					},
				],
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "interior",
				title: "Interior",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
	});
	const blockers = readSpaceDeleteBlockersFn(prepareGameConfigFn(config), "interior");
	expect(blockers.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"items",
				"A",
				"production",
				"lines",
				0,
				"line",
				"outcome",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"space",
				"spaceUid",
			],
			[
				"items",
				"A",
				"interactions",
				0,
				"dragged",
				0,
				"line",
				"outcome",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"destination",
				"spaceUid",
			],
			[
				"items",
				"A",
				"interactions",
				0,
				"receiver",
				0,
				"line",
				"outcome",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"space",
				"spaceUid",
			],
		]),
	);
	expect(blockers).toHaveLength(3);
});

it("retains the exact referring Space when deleting an earlier catalogue entry shifts hypothetical indices", () => {
	const target = SpaceSchema.parse({
		uid: "A",
		title: "Target",
		atmosphereUid: "atmosphere:default",
		width: 1,
		height: 1,
		board: [],
	});
	const referrer = SpaceSchema.parse({
		...target,
		uid: "B",
		title: "Referrer",
		conditions: timeConditions.conditions,
		reactions: [
			{
				uid: "react",
				title: "React",
				conditionUid: "condition:daytime",
				lines: [
					createLine({
						uid: "line:B",
						outcome: OutcomeTableSchema.parse({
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
													type: "space",
													space: {
														type: "space",
														spaceUid: "A",
													},
												},
											],
										},
									],
								},
							],
						}),
					}),
				].map((line) => ({
					line,
					weight: 1,
				})),
			},
		],
	});
	const config = prepareGameConfigFn({
		...studioTestConfig,
		spaces: [
			target,
			referrer,
		],
	});
	const blockers = readSpaceDeleteBlockersFn(config, target.uid);
	expect(blockers).toHaveLength(1);
	expect(blockers[0].path).toEqual([
		"spaces",
		1,
		"reactions",
		0,
		"lines",
		0,
		"line",
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"space",
		"spaceUid",
	]);
	expect(
		readSpaceDeleteBlockerLocationFn({
			config,
			path: blockers[0].path,
		}),
	).toMatchObject({
		kind: "space",
		space: {
			uid: "B",
		},
		lineUid: "line:B",
		reactionUid: "react",
	});
});
