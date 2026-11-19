import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readSpaceDeleteBlockerLocationFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockerLocationFn";

import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

const item = studioTestConfig.items[101];
if (item === undefined) throw new Error("Missing fixture Item.");
const config = prepareGameConfigFn({
	...studioTestConfig,
	items: {
		101: {
			...item,
			interval: [
				{
					uid: 13001,
					intervalMs: 1000,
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
				lines: [
					{
						...createLine({
							uid: 13002,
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
		uid: 2,
		production: true,
		suffix: [
			"space",
			"spaceUid",
		],
	},
	{
		uid: 3,
		production: false,
		suffix: [
			"space",
			"spaceUid",
		],
	},
])(
	"keeps exact line/outcome identity with numeric Item UID $uid and exact path tokens",
	({ uid, suffix, production }) => {
		const source = config.itemById.get(101);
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
							"interval",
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
			sectionId: production ? "production" : "interval",
			search: {
				productionUid: production ? 13002 : undefined,
				intervalUid: production ? undefined : 13001,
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
		uid: 13003,
		title: "Workshop requirement",
		children: [
			{
				type: "in-space" as const,
				spaceUid: 201,
				not: false,
			},
		],
	};
	const current = {
		...config,
		itemById: new Map([
			[
				101,
				{
					...item,
					conditions: [
						...item.conditions,
						{
							uid: 13004,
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
				101,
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
			ruleSetUid: 13003,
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
		space: 201,
	});
	const replacement = {
		...config,
		itemById: new Map(),
		start: {
			time: 720,
			currentSpaceUid: 203,
			initialSpaceUids: [
				203,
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
		space: 203,
	});
	expect(
		readSpaceDeleteBlockerLocationFn({
			config: replacement,
			path: [
				"items",
				101,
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
				101,
				ItemSchema.parse({
					...item,
					interactions: [
						{
							uid: 13005,
							on: "apply" as const,
							selector: {
								type: "item" as const,
								itemUid: 101,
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
															spaceUid: 201,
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
				101,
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
