import { expect, it } from "vitest";
import { readDiagnosticLocationFn } from "~studio/game-config-diagnostic/fn/readDiagnosticLocationFn";
import { config, item, targetPlanItem } from "./readDiagnosticLocationFn.test/fixture";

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
		const target = readDiagnosticLocationFn({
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
		readDiagnosticLocationFn({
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
		location: "Workshop requirement › Rule 1",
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
		readDiagnosticLocationFn({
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
			timeOfDayMs: 43_200_000,
			currentSpaceUid: 203,
			initialSpaceUids: [
				203,
			],
		},
	};
	expect(
		readDiagnosticLocationFn({
			config: replacement,
			path,
		}),
	).toEqual({
		kind: "board",
		space: 203,
	});
	expect(
		readDiagnosticLocationFn({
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
		readDiagnosticLocationFn({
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
				targetPlanItem,
			],
		]),
	};
	expect(
		readDiagnosticLocationFn({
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
