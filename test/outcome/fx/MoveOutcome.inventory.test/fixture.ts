import { Effect } from "effect";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const move = {
	type: "move",
	distance: "close",
	rules: [],
} satisfies OutcomeSchema.Type;
export const output = {
	type: "item",
	itemUid: "output",
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
	rules: [],
} satisfies OutcomeSchema.Type;
const base = createMergeTestConfig({
	board: {
		width: 2,
		height: 1,
	},
	rule: {
		target: {
			type: "item",
			itemUid: "target",
		},
		action: "use",
		effect: "remove",
		outcome: tableFn([
			{
				type: "template",
				templateUid: "cleared",
				space: 0,
				rules: [],
			},
			output,
		]),
	},
});
export const config = GameConfigSchema.parse({
	...base,
	start: {
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "cleared",
			},
		],
	},
	templates: [
		{
			uid: "room",
			title: "Room",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: "target",
					x: 0,
					y: 0,
				},
			],
		},
		{
			uid: "cleared",
			title: "Cleared",
			width: 2,
			height: 1,
			board: [],
		},
	],
	items: {
		...base.items,
		source: {
			...base.items.source,
			lines: [
				LineSchema.parse({
					uid: "walk",
					title: "Walk",
					runtimeMs: 0,
					input: [],
					rules: [],
					outcome: tableFn([
						move,
						move,
					]),
				}),
			],
		},
		blocker: {
			...base.items.blocker,
			merge: [
				{
					action: "space",
					space: {
						type: "inventory",
						templateUid: "room",
					},
					effect: "keep",
				},
			],
		},
	},
});
export const setupFx = Effect.gen(function* () {
	for (const [id, itemUid, x] of [
		[
			"moving",
			"source",
			0,
		],
		[
			"portal",
			"blocker",
			1,
		],
	] as const)
		yield* spawnItemFx({
			id,
			itemUid,
			location: {
				scope: "board",
				space: 0,
				position: {
					x,
					y: 0,
				},
			},
		});
});
