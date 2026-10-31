import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { applyMergeRuntimeFx } from "~/item-merge/fx/applyMergeRuntimeFx";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const move = {
	type: "move",
	distance: "close",
	...constantOutcomeConditions,
} satisfies OutcomeSchema.Type;
export const output = {
	type: "item",
	itemUid: "output",
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
	...constantOutcomeConditions,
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
				type: "space-reset",
				spaceUid: "cleared",
				targetSpaceUid: "cleared",
				...constantOutcomeConditions,
			},
			output,
		]),
	},
});
export const config = GameConfigSchema.parse({
	...base,
	start: {
		time: 720,
		currentSpaceUid: "cleared",
		initialSpaceUids: [
			"cleared",
		],
	},
	spaces: [
		...base.spaces.filter(
			(space) =>
				![
					"room",
					"cleared",
				].includes(space.uid),
		),
		{
			atmosphereUid: "atmosphere:default",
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
			atmosphereUid: "atmosphere:default",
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
			...constantConditions,
			...base.items.source,
			lines: [
				LineSchema.parse({
					...constantLineConditions,
					uid: "walk",
					title: "Walk",
					input: [],
					outcome: tableFn([
						move,
						move,
					]),
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "walk",
						lineUid: "walk",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		blocker: {
			...constantConditions,
			...base.items.blocker,
			merge: [
				{
					action: "space",
					space: {
						type: "inventory",
						spaceUid: "room",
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
				space: readSpaceInstanceIdFn({
					spaceUid: "cleared",
				}),
				position: {
					x,
					y: 0,
				},
			},
		});
});

/** The outer rule snapshot predates the room; the merge's target effect destroys it. */
export const removeNewRoomOwnerFx = modifyRuntimeFx((runtime) =>
	Effect.gen(function* () {
		const inventory = yield* resolveSpaceInstanceFx({
			ownerItemId: "portal",
			spaceUid: "room",
			runtime,
		});
		if (inventory === undefined) return yield* Effect.die("Expected live room owner");
		let draft = inventory.runtime;
		for (const itemId of [
			"portal",
			"moving",
		]) {
			const relocated = yield* relocateBoardItemFx({
				itemId,
				originItemId: "portal",
				runtime: draft,
				origin: {
					scope: "board",
					space: inventory.space,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			draft = relocated.runtime;
		}
		const source = yield* readBoardRuntimeItemByIdFx({
			itemId: "moving",
			runtime: draft,
		});
		const target = yield* readBoardRuntimeItemByIdFx({
			itemId: "portal",
			runtime: draft,
		});
		const result = yield* applyMergeRuntimeFx({
			rule: source.item.merge![0],
			ruleIndex: 0,
			runtime: draft,
			source,
			target,
		});
		return [
			result.runtime,
			result.runtime,
			result.facts,
		] as const;
	}),
);
