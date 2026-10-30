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
			...item,
			lines: [
				createLine({
					uid: "line:expired",
					trigger: "item-termination",
				}),
			],
		},
	},
});

it.each([
	{
		uid: "outcome",
		suffix: [
			"space",
			"spaceUid",
		],
	},
	{
		uid: "roll",
		suffix: [
			"space",
			"spaceUid",
		],
	},
])(
	"keeps exact line/outcome identity when Item UID $uid matches a path token",
	({ uid, suffix }) => {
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
				"lines",
				0,
				"outcome",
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
			sectionId: "lifetime",
			search: {
				lineUid: "line:expired",
				merge: undefined,
				outcomeSet: 2,
				outcomeRoll: 3,
				outcomeIndex: 4,
			},
		});
		if (target?.kind !== "item") throw new Error("Missing Item target.");
		expect(target.item).toBe(current.itemById.get(uid));
	},
);

it("keeps a merge receiver destination separate from a nested outcome destination", () => {
	expect(
		readSpaceDeleteBlockerLocationFn({
			config,
			path: [
				"items",
				"water",
				"merge",
				1,
				"space",
				"spaceUid",
			],
		}),
	).toMatchObject({
		kind: "item",
		sectionId: "merges",
		search: {
			lineUid: undefined,
			merge: 1,
			outcomeSet: undefined,
			outcomeRoll: undefined,
			outcomeIndex: undefined,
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
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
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
		space: "initial",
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
