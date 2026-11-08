import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { Effect } from "effect";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
export const order: OrderOutcomeSchema.Type = {
	type: "order",
	target: {
		type: "query",
		itemUid: "forge",
		distance: "far",
	},
	productionUid: "recipe:slow",
};
export const productionUid = order.productionUid;
export const locationFn = (x: number, y = 0) => ({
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
): OutcomePlanSchema.Type => ({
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
	const base = createJobTestConfig();
	const forge = base.items.forge;
	const recipe = {
		...forge.production!.lines[0],
		runWhile: undefined,
		available: "condition:coin-cost",
		input: material ? forge.production!.lines[0].input : [],
		outcome: {
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: "coins",
					delta: -3,
				},
			],
		},
	};
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: "coins",
				title: "Coins",
			},
		],
		items: {
			...base.items,
			forge: {
				...forge,
				conditions: [
					...forge.conditions,
					{
						uid: "condition:coin-cost",
						title: "Enough coins",
						root: {
							type: "counter",
							counterUid: "coins",
							min: 3,
						},
					},
				],
				counters: [
					{
						uid: "coins",
						initial: 5,
						min: 0,
					},
				],
				production: {
					lines: [
						{
							...forge.production?.lines[0],
							...recipe,
							runtimeMs: 100,
							uid: "recipe:fast",
						},
						{
							...forge.production?.lines[0],
							...recipe,
							runtimeMs: 500,
							uid: "recipe:slow",
						},
					],
				},
			},
			water: {
				...base.items.water,
				...timeConditions,

				interval: [
					{
						uid: "orders",
						intervalMs: 100,
						available: "condition:daytime",
						...tableFn([
							order,
						]),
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
	const subject = runtime.items.find(({ id }) => id === "source");
	if (subject === undefined) throw new Error("Missing Order source");
	return yield* attemptOutcomePlanFx({
		definitions: source,
		subject,
		origin: locationFn(0),
		runtime,
		randomSeed: "order-proof",
		outcome: tableFn(outcomes),
	});
});
