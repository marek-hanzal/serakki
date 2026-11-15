import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { Effect } from "effect";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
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
export const locationFn = (runtime: RuntimeSchema.Type, x: number, y = 0) => {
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
export const prepareFx = Effect.fn(function* () {
	const source = yield* spawnItemFx({
		itemUid: U.water,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
	const ticket = yield* spawnItemFx({
		itemUid: U.tool,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 1,
		},
	});
	const near = yield* spawnItemFx({
		itemUid: U.forge,
		spaceUid: U.home,
		position: {
			x: 1,
			y: 0,
		},
	});
	const far = yield* spawnItemFx({
		itemUid: U.forge,
		spaceUid: U.home,
		position: {
			x: 2,
			y: 0,
		},
	});
	return {
		source,
		ticket,
		near,
		far,
	};
});
/** Inspect an unpublished candidate under the actual write-owned RNG and allocator. */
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
	const source = config.items[U.water];
	const origin = locationFn(runtime, 0);
	const subject = runtime.items.find(
		(item) =>
			item.item.uid === U.water &&
			item.location.space === origin.space &&
			item.location.position.x === 0 &&
			item.location.position.y === 0,
	);
	if (subject === undefined) throw new Error("Missing Order source");
	return yield* modifyRuntimeFx((canonical) =>
		Effect.gen(function* () {
			const attempted = yield* attemptOutcomePlanFx({
				definitions: source,
				subject,
				origin,
				runtime,
				outcome: tableFn(outcomes),
			});
			return [
				attempted,
				canonical,
				[],
			] as const;
		}),
	);
});
