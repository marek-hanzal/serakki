import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { Effect } from "effect";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { attemptDirectOutcomePlanFx } from "~/outcome/fx/attemptDirectOutcomePlanFx";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { DirectOutcomeSchema } from "~/outcome/schema/DirectOutcomeSchema";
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
		DirectOutcomeSchema.Type,
		...DirectOutcomeSchema.Type[],
	],
): DirectOutcomePlanSchema.Type => ({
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
		...forge.production!.lines[0],
		available: undefined,
		input: [
			{
				type: "counter",
				target: {
					type: "self",
				},
				counterUid: "coins",
				cost: 3,
			},
			...(material ? forge.production!.lines[0].input : []),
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
					defaultLineUid: "recipe:fast",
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

				reactions: [
					{
						uid: "orders",
						title: "Orders",
						conditionUid: "condition:daytime",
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
		DirectOutcomeSchema.Type,
		...DirectOutcomeSchema.Type[],
	] = [
		order,
	],
) {
	const source = config.items.water;
	const subject = runtime.items.find(({ id }) => id === "source");
	if (subject === undefined) throw new Error("Missing Order source");
	return yield* attemptDirectOutcomePlanFx({
		definitions: source,
		subject,
		origin: locationFn(0),
		runtime,
		randomSeed: "order-proof",
		outcome: tableFn(outcomes),
	});
});
