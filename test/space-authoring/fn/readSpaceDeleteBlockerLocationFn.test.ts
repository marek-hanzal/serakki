import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readSpaceDeleteBlockerLocationFn } from "~/space-authoring/fn/readSpaceDeleteBlockerLocationFn";

import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

const item = studioTestConfig.items.water;
if (item === undefined) throw new Error("Missing fixture Item.");
const config = prepareGameConfigFn({
	...studioTestConfig,
	items: {
		water: {
			...timeConditions,
			...item,
			reactions: [
				{
					uid: "react",
					title: "React",
					conditionUid: "condition:daytime",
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
											type: "time",
											time: 0,
										},
									],
								},
							],
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						...createLine({
							uid: "line:production-expired",
						}),
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
	},
});

it.each([
	{
		uid: "outcome",
		production: true,
		suffix: [
			"space",
			"spaceUid",
		],
	},
	{
		uid: "roll",
		production: false,
		suffix: [
			"space",
			"spaceUid",
		],
	},
])(
	"keeps exact line/outcome identity when Item UID $uid matches a path token",
	({ uid, suffix, production }) => {
		const source = config.itemById.get("water");
		if (source === undefined) throw new Error("Missing fixture Item.");
		const current = {
			...config,
			itemById: new Map([
				[
					uid,
					{
						...source,
						uid,
					},
				],
			]),
		};
		const target = readSpaceDeleteBlockerLocationFn({
			config: current,
			path: [
				"items",
				uid,
				...(production
					? [
							"production",
							"lines",
							0,
						]
					: [
							"reactions",
							0,
						]),
				...(production
					? [
							"outcome",
						]
					: []),
				"sets",
				2,
				"roll",
				3,
				"outcome",
				4,
				...suffix,
			],
		});
		expect(target).toMatchObject({
			kind: "item",
			sectionId: production ? "production" : "reactions",
			search: {
				lineUid: production ? "line:production-expired" : undefined,
				productionUid: production ? "line:production-expired" : undefined,
				reactionUid: production ? undefined : "react",
				interaction: undefined,
				outcomeSet: 2,
				outcomeRoll: 3,
				outcomeIndex: 4,
			},
		});
		if (target?.kind !== "item") throw new Error("Missing Item target.");
		expect(target.item).toBe(current.itemById.get(uid));
	},
);

it("opens the exact RuleSet containing a Space deletion blocker", () => {
	const ruleSet = {
		type: "group" as const,
		operator: "and" as const,
		uid: "workshop",
		title: "Workshop requirement",
		children: [
			{
				type: "in-space" as const,
				spaceUid: "initial",
				not: false,
			},
		],
	};
	const current = {
		...config,
		itemById: new Map([
			[
				"water",
				{
					...item,
					conditions: [
						...timeConditions.conditions,
						{
							uid: "condition:workshop",
							title: "Workshop",
							root: {
								...ruleSet,
								not: false,
							},
						},
					],
				},
			],
		]),
	};
	expect(
		readSpaceDeleteBlockerLocationFn({
			config: current,
			path: [
				"items",
				"water",
				"conditions",
				item.conditions.length,
				"root",
				"children",
				0,
				"spaceUid",
			],
		}),
	).toMatchObject({
		kind: "item",
		sectionId: "conditions",
		sectionLabel: "Conditions",
		location: "Workshop requirement › Rule 1 › Space",
		search: {
			ruleSetUid: "workshop",
		},
	});
});

it("resolves a retained diagnostic against the current starting assignment and current owners", () => {
	const path = [
		"start",
		"initialSpaceUids",
		0,
	];
	expect(
		readSpaceDeleteBlockerLocationFn({
			config,
			path,
		}),
	).toEqual({
		kind: "board",
		space: "initial",
	});
	const replacement = {
		...config,
		itemById: new Map(),
		start: {
			time: 720,
			currentSpaceUid: "second",
			initialSpaceUids: [
				"second",
			],
		},
	};
	expect(
		readSpaceDeleteBlockerLocationFn({
			config: replacement,
			path,
		}),
	).toEqual({
		kind: "board",
		space: "second",
	});
	expect(
		readSpaceDeleteBlockerLocationFn({
			config: replacement,
			path: [
				"items",
				"water",
				"lines",
				0,
				"outcome",
				"sets",
				0,
			],
		}),
	).toBeUndefined();
	expect(
		readSpaceDeleteBlockerLocationFn({
			config: replacement,
			path: [
				"start",
				"initialSpaceUids",
				1,
			],
		}),
	).toBeUndefined();
});

// A direct branch has no Line path between its participant and the weighted plan.
it("opens the exact Target weighted plan for a Space deletion blocker", () => {
	const current = {
		...config,
		itemById: new Map([
			[
				"water",
				ItemSchema.parse({
					...item,
					interactions: [
						{
							uid: "interaction:space",
							on: "apply" as const,
							selector: {
								type: "item" as const,
								itemUid: "water",
							},
							receiver: {
								type: "roll-set" as const,
								sets: [
									{
										type: "roll" as const,
										weight: 1,
										roll: [
											{
												chance: 0.5,
												outcome: [
													{
														type: "space" as const,
														space: {
															type: "space" as const,
															spaceUid: "initial",
														},
													},
												],
											},
										],
									},
								],
							},
						},
					],
				}),
			],
		]),
	};
	expect(
		readSpaceDeleteBlockerLocationFn({
			config: current,
			path: [
				"items",
				"water",
				"interactions",
				0,
				"receiver",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"space",
				"spaceUid",
			],
		}),
	).toMatchObject({
		kind: "item",
		sectionId: "apply",
		search: {
			interaction: 0,
			interactionBranch: "receiver",
			outcomeSet: 0,
			outcomeRoll: 0,
			outcomeIndex: 0,
		},
	});
});
