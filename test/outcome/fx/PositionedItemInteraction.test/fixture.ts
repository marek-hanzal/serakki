import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { constantConditions } from "~test/condition/support/constantConditions";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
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
		destination: {
			type: "space",
			spaceUid: "remote",
		},
		position: {
			x: 1,
			y: 0,
		},
		...constantOutcomeConditions,
	}) satisfies ItemOutcomeSchema.Type;
export const replaceRule = {
	rule: {
		uid: "interaction:e209771915300fefa928c18f",
		on: "apply" as const,
		selector: {
			type: "item",
			itemUid: "target",
		},
		dragged: [
			{
				lineUid: "interaction-line:e209771915300fefa928c18f:dragged",
				weight: 1,
			},
		],
		receiver: [
			{
				lineUid: "interaction-line:e209771915300fefa928c18f:target",
				weight: 1,
			},
		],
	},
	lines: [
		{
			uid: "interaction-line:e209771915300fefa928c18f:dragged",
			title: "dragged Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "remove",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		},
		{
			uid: "interaction-line:e209771915300fefa928c18f:target",
			title: "target Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "replace",
										itemUid: "result",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		},
	],
} satisfies createInteractionTestConfig.Binding;
export const targetOutcomeBindingFn = (
	outcome: OutcomeSequenceSchema.Type,
): createInteractionTestConfig.Binding => ({
	...replaceRule,
	lines: replaceRule.lines.map((line) =>
		line.uid === replaceRule.rule.receiver?.[0].lineUid
			? {
					...line,
					outcome: OutcomeTableSchema.parse({
						type: "roll-set",
						sets: readOutcomeSetsFn(outcome).map((set) => ({
							type: "roll",
							weight: 1,
							...constantOutcomeConditions,
							roll: [
								...(line.outcome.sets?.[0].roll ?? []),
								...readOutcomeRollsFn(set),
							],
						})),
					}),
				}
			: line,
	),
});
export const draggedOutcomeBindingFn = (
	outcome: OutcomeTableSchema.Type,
	target: SelectorSchema.Type,
): createInteractionTestConfig.Binding => ({
	rule: {
		...replaceRule.rule,
		on: "apply",
		selector: target,
		dragged: [
			{
				lineUid: "custom-dragged",
				weight: 1,
			},
		],
	},
	lines: [
		...replaceRule.lines,
		LineSchema.parse({
			uid: "custom-dragged",
			title: "Dragged results",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome,
		}),
	],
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
		receiver: [
			{
				lineUid: "second-replace",
				weight: 1,
			},
		],
	},
	lines: [
		...replaceRule.lines,
		LineSchema.parse({
			uid: "second-replace",
			title: "Second replacement",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: tableFn([
				{
					type: "replace",
					itemUid: "output",
					...constantOutcomeConditions,
				},
			]),
		}),
	],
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
		lines: [
			...new Map(
				bindings
					.flatMap(({ lines }) => lines)
					.map((line) => [
						line.uid,
						line,
					]),
			).values(),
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
						...constantConditions,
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
