import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
export const OrderTestUids = {
	coins: 201,
	coinCost: 202,
	fast: 203,
	slow: 204,
	orders: 205,
} as const;
const U = JobTestUids;
const O = OrderTestUids;
export const order: OrderOutcomeSchema.Type = {
	type: "order",
	target: {
		type: "query",
		itemUid: U.forge,
		distance: "far",
	},
	productionUid: O.slow,
};
export const productionUid = order.productionUid;
export const locationFn = (runtime: Pick<StateSchema.Type, "spaces">, x: number, y = 0) => {
	const space = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid: U.home,
	});
	if (space === undefined) throw new Error("Missing initialized Order home");
	return {
		space,
		position: {
			x,
			y,
		},
	};
};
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
	const forge = base.items[U.forge];
	const recipe = {
		...forge.production!.lines[0],
		runWhile: undefined,
		available: O.coinCost,
		input: material ? forge.production!.lines[0].input : [],
		outcome: {
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: O.coins,
					delta: -3,
				},
			],
		},
	};
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: O.coins,
				title: "Coins",
			},
		],
		items: {
			...base.items,
			[U.forge]: {
				...forge,
				conditions: [
					...forge.conditions,
					{
						uid: O.coinCost,
						title: "Enough coins",
						root: {
							type: "counter",
							counterUid: O.coins,
							min: 3,
						},
					},
				],
				counters: [
					{
						uid: O.coins,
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
							uid: O.fast,
						},
						{
							...forge.production?.lines[0],
							...recipe,
							runtimeMs: 500,
							uid: O.slow,
						},
					],
				},
			},
			[U.water]: {
				...base.items[U.water],

				interval: [
					{
						uid: O.orders,
						intervalMs: 100,
						available: 1011,
						...tableFn([
							order,
						]),
					},
				],
			},
		},
	});
};
