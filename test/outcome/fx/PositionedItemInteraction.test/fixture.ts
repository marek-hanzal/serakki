import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { timeConditions } from "~test/condition/support/timeConditions";

import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { match, P } from "ts-pattern";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export { tableFn };
export const locationFn = (
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "remote",
	}),
): BoardLocationSchema.Type => ({
	scope: "board",
	space,
	position: {
		x,
		y: 0,
	},
});
export const dropFn = (quantity = 1) =>
	({
		subject: "item" as const,
		type: "item",
		itemUid: "source",
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		target: {
			type: "position",
			spaceUid: "remote",
			x: 1,
			y: 0,
		},
	}) satisfies ItemOutcomeSchema.Type;
export const untargetedDropFn = (quantity = 1, spaceUid = "remote") => {
	const { target: _, ...spawn } = dropFn(quantity);
	return {
		...spawn,
		destination: {
			type: "space",
			spaceUid,
		},
	} satisfies ItemOutcomeSchema.Type;
};
export const replaceRule = {
	rule: {
		uid: "interaction:e209771915300fefa928c18f",
		on: "apply" as const,
		selector: {
			type: "item",
			itemUid: "target",
		},
		dragged: {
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
									type: "remove",
								},
							],
						},
					],
				},
			],
		},
		receiver: {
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
									type: "replace",
									itemUid: "result",
								},
							],
						},
					],
				},
			],
		},
	},
} satisfies createInteractionTestConfig.Binding;
export const targetOutcomeBindingFn = (
	outcome: OutcomeSequenceSchema.Type,
): createInteractionTestConfig.Binding => ({
	...replaceRule,
	rule: {
		...replaceRule.rule,
		receiver: DirectOutcomePlanSchema.parse({
			type: "roll",
			roll: [
				...replaceRule.rule.receiver.sets[0].roll,
				...readOutcomeRollsFn(outcome),
			],
		}),
	},
});
export const draggedOutcomeBindingFn = (
	outcome: OutcomePlanSchema.Type,
	target: SelectorSchema.Type,
): createInteractionTestConfig.Binding => ({
	rule: {
		...replaceRule.rule,
		on: "apply",
		selector: target,
		dragged: DirectOutcomePlanSchema.parse(outcome),
	},
});
export const secondReplacementBinding: createInteractionTestConfig.Binding = {
	rule: {
		...replaceRule.rule,
		uid: "second-replacement",
		on: "apply",
		selector: {
			type: "item",
			itemUid: "result",
		},
		receiver: DirectOutcomePlanSchema.parse(
			tableFn([
				{
					type: "replace",
					itemUid: "output",
				},
			]),
		),
	},
};
export const configFn = (
	binding:
		| createInteractionTestConfig.Binding
		| readonly [
				createInteractionTestConfig.Binding,
				...createInteractionTestConfig.Binding[],
		  ] = replaceRule,
	width = 4,
) => {
	const bindings = match(binding)
		.with(
			{
				rule: P.any,
			},
			(binding) => [
				binding,
			],
		)
		.otherwise((bindings) => [
			...bindings,
		]);
	return createInteractionTestConfig({
		board: {
			width,
			height: 1,
		},
		rule: [
			bindings[0].rule,
			...bindings.slice(1).map(({ rule }) => rule),
		],
	});
};
export const spawnFx = (
	id: string,
	itemUid: string,
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "remote",
	}),
) =>
	spawnItemFx({
		id,
		itemUid,
		location: locationFn(x, space),
	});
export const applyFx = (
	outcomes: readonly OutcomeSchema.Type[] = [
		dropFn(),
	],
) =>
	Effect.gen(function* () {
		const current = yield* readRuntimeFx();
		if (!Object.hasOwn(current.spaceUidByInstance, current.currentSpace)) yield* startFx();
		return yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				const resolved = yield* resolveOutcomeTableFx({
					definitions: {
						uid: "owner",
						...timeConditions,
					},
					ownerItemId: "owner",
					origin: locationFn(
						0,
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
					),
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
							originItemId: "owner",
							effects: applied.effects,
						},
					],
				] as const;
			}),
		);
	});
