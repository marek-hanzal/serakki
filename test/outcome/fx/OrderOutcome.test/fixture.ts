import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { Effect } from "effect";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
export const order: OrderOutcomeSchema.Type = {
	type: "order",
	target: {
		type: "query",
		query: {
			selector: {
				type: "item",
				itemUid: "forge",
			},
			distance: "far",
		},
	},
	productionUid: "recipe:slow",
};
export const executionUid = readItemLineUseUidFn({
	type: "production",
	uid: order.productionUid,
});
export const locationFn = (x: number, y = 0) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});
export const tableFn = (
	outcome: [
		OutcomeSchema.Type,
		...OutcomeSchema.Type[],
	],
): OutcomeTableSchema.Type => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			weight: 1,
			roll: [
				{
					chance: 1 as const,
					outcome,
				},
			],
		},
	],
});
export const configFn = (material = false) => {
	const base = createJobTestConfig(1);
	const forge = base.items.forge;
	const recipe = {
		...forge.production!.lines[0].line,
		input: [
			{
				type: "counter",
				target: {
					type: "self",
				},
				counterUid: "coins",
				cost: 3,
			},
			...(material ? forge.production!.lines[0].line.input : []),
		],
	};
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...forge,
				counters: [
					{
						uid: "coins",
						title: "Coins",
						initial: 5,
						min: 0,
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							...forge.production?.lines[0],
							uid: "recipe:fast",
							runtimeMs: 100,
							default: true,
							line: {
								...recipe,
								uid: "line:order:" + "recipe:fast",
							},
						},
						{
							...forge.production?.lines[0],
							uid: "recipe:slow",
							runtimeMs: 500,
							line: {
								...recipe,
								uid: "line:order:" + "recipe:slow",
							},
						},
					],
				},
			},
			water: {
				...base.items.water,
				...timeConditions,

				reactions: [
					{
						uid: "orders",
						title: "Orders",
						conditionUid: "condition:daytime",
						lines: [
							{
								line: {
									uid: "order-line",
									title: "Order",
									input: [
										{
											type: "materials",
											mode: "consume",
											quantity: 1,
											query: {
												selector: {
													type: "item",
													itemUid: "tool",
												},
												distance: "any",
											},
										},
									],
									outcome: tableFn([
										order,
									]),
								},
								weight: 1,
							},
						],
					},
				],
			},
		},
	});
};
export const prepareFx = Effect.fn(function* () {
	yield* spawnItemFx({
		id: "source",
		itemUid: "water",
		location: locationFn(0),
	});
	yield* spawnItemFx({
		id: "ticket",
		itemUid: "tool",
		location: locationFn(0, 1),
	});
	yield* spawnItemFx({
		id: "near",
		itemUid: "forge",
		location: locationFn(1),
	});
	yield* spawnItemFx({
		id: "far",
		itemUid: "forge",
		location: locationFn(2),
	});
});
export const attemptFx = Effect.fn(function* (
	config: GameConfigSchema.Type,
	runtime: RuntimeSchema.Type,
	outcomes: [
		OutcomeSchema.Type,
		...OutcomeSchema.Type[],
	] = [
		order,
	],
) {
	const source = config.items.water;
	const line = {
		...source.reactions![0].lines[0].line,
		outcome: tableFn(outcomes),
	};
	return yield* attemptImmediateLineFx({
		definitions: source,
		subjectItemId: "source",
		origin: locationFn(0),
		runtime,
		randomSeed: "order-proof",
		candidates: [
			{
				line,
				executionUid: "reaction:order-proof",
				weight: 1,
			},
		],
	});
});
