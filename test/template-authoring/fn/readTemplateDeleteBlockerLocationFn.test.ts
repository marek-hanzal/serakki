import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readTemplateDeleteBlockerLocationFn } from "~/template-authoring/fn/readTemplateDeleteBlockerLocationFn";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

const translator = createTranslatorFn({
	translations: {},
});
const item = editorTestConfig.items.water;
if (item === undefined) throw new Error("Missing fixture Item.");
const config = prepareGameConfigFn({
	...editorTestConfig,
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
			"templateUid",
		],
		destination: "Inventory",
	},
	{
		uid: "roll",
		suffix: [
			"space",
			"templateUid",
		],
		destination: "Inventory",
	},
	{
		uid: "space",
		suffix: [
			"templateUid",
		],
		destination: "Template",
	},
])(
	"keeps exact line/outcome identity when Item UID $uid matches a path token",
	({ uid, suffix, destination }) => {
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
		const target = readTemplateDeleteBlockerLocationFn({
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
			translator,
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
			location: `line:expired › Outcome set 3 › Roll 4 › Outcome 5 › ${destination}`,
		});
		if (target?.kind !== "item") throw new Error("Missing Item target.");
		expect(target.item).toBe(current.itemById.get(uid));
	},
);

it("keeps a merge receiver destination separate from a nested outcome destination", () => {
	expect(
		readTemplateDeleteBlockerLocationFn({
			config,
			path: [
				"items",
				"water",
				"merge",
				1,
				"space",
				"templateUid",
			],
			translator,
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
		location: "Merge 2 › Inventory",
	});
});

it("resolves a retained diagnostic against the current starting assignment and current owners", () => {
	const path = [
		"start",
		"spaces",
		0,
		"templateUid",
	];
	expect(
		readTemplateDeleteBlockerLocationFn({
			config,
			path,
			translator,
		}),
	).toEqual({
		kind: "board",
		space: 0,
	});
	const replacement = {
		...config,
		itemById: new Map(),
		start: {
			currentSpace: 7,
			spaces: [
				{
					space: 7,
					templateUid: "initial",
				},
			],
		},
	};
	expect(
		readTemplateDeleteBlockerLocationFn({
			config: replacement,
			path,
			translator,
		}),
	).toEqual({
		kind: "board",
		space: 7,
	});
	expect(
		readTemplateDeleteBlockerLocationFn({
			config: replacement,
			path: [
				"items",
				"water",
				"lines",
				0,
				"outcome",
				0,
			],
			translator,
		}),
	).toBeUndefined();
	expect(
		readTemplateDeleteBlockerLocationFn({
			config: replacement,
			path: [
				"start",
				"spaces",
				1,
				"templateUid",
			],
			translator,
		}),
	).toBeUndefined();
});
