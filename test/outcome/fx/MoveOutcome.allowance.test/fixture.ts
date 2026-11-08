import { timeConditions } from "~test/condition/support/timeConditions";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";

export const move = {
	type: "move",
} satisfies OutcomeSchema.Type;
export const moves = Array.from(
	{
		length: 130,
	},
	() => move,
);
const tail = {
	type: "space",
	space: {
		type: "space",
		spaceUid: "room-7",
	},
} satisfies OutcomeSchema.Type;
export const createMoveConfig = () => {
	const base = createInteractionTestConfig({
		board: {
			width: 2,
			height: 1,
		},
		rule: {
			uid: "contact",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
		},
	});
	base.items.source.production = {
		lines: [
			ProductionLineSchema.parse({
				uid: "wander",
				title: "Wander",
				runtimeMs: 100,
				input: [],
				outcome: tableFn([
					...moves,
					tail,
				]),
			}),
		],
	};
	return base;
};
export const setupFx = Effect.gen(function* () {
	for (const [id, itemUid, x] of [
		[
			"moving",
			"source",
			0,
		],
		[
			"target",
			"target",
			1,
		],
	] as const)
		yield* spawnItemFx({
			id,
			itemUid,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x,
					y: 0,
				},
			},
		});
});
export const applyFx = (
	outcomes: OutcomeSchema.Type[] = [
		...moves,
		tail,
	],
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: "moving",
					...timeConditions,
				},
				ownerItemId: "moving",
				origin: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
				outcome: tableFn(outcomes),
			});
			const applied = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
			if (applied.type === "block") return yield* applied.error;
			const next = applied.runtime;
			return [
				next,
				next,
				[
					{
						type: "outcome:applied" as const,
						originItemId: "moving",
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);
