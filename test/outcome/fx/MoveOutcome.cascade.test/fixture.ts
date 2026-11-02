import { constantConditions } from "~test/condition/support/constantConditions";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";

export const move = {
	type: "move",
	distance: "close",
	...constantOutcomeConditions,
} satisfies OutcomeSchema.Type;
export const createCascadeConfig = (branches = 1, renewTarget = true) => {
	const branch = LineSchema.parse({
		...constantLineConditions,
		uid: "cascade-dragged",
		title: "Dragged cascade",
		input: [],
		outcome: tableFn([
			...(renewTarget
				? [
						{
							subject: "item" as const,
							type: "item",
							itemUid: "target",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						} satisfies OutcomeSchema.Type,
					]
				: []),
			...Array.from(
				{
					length: branches,
				},
				() => move,
			),
			{
				type: "space",
				space: {
					type: "space",
					spaceUid: "room-7",
				},
				...constantOutcomeConditions,
			},
		]),
	});
	const target = LineSchema.parse({
		...constantLineConditions,
		uid: "cascade-target",
		title: "Target remove",
		input: [],
		outcome: tableFn([
			{
				type: "remove",
				...constantOutcomeConditions,
			},
		]),
	});
	const base = createInteractionTestConfig({
		board: {
			width: 2,
			height: 1,
		},
		rule: {
			uid: "cascade",
			on: "apply",
			first: "target",
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: branch.uid,
					weight: 1,
				},
			],
			...(renewTarget
				? {
						receiver: [
							{
								lineUid: target.uid,
								weight: 1,
							},
						],
					}
				: {}),
		},
		lines: [
			branch,
			target,
		],
	});
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...constantConditions,
				...base.items.source,
				lines: [
					...base.items.source.lines,
					LineSchema.parse({
						...constantLineConditions,
						uid: "wander",
						title: "Wander",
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
							uid: "wander",
							lineUid: "wander",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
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
		move,
	],
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: "moving",
					...constantConditions,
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
