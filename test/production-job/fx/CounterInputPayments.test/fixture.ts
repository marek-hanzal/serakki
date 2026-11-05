import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { applyCounterChangeFx } from "~/counter/fx/applyCounterChangeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const space = readSpaceInstanceIdFn({
	spaceUid: "home",
});
export const executionUidFn = (uid: string) =>
	readItemLineUseUidFn({
		type: "production",
		uid,
	});
export const locationFn = (x: number) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y: 0,
	},
});

export const createCounterPaymentConfigFn = () => {
	const base = createJobTestConfig(3, 100);
	const query = {
		type: "query" as const,
		query: {
			selector: {
				type: "item" as const,
				itemUid: "water",
			},
			distance: "far" as const,
		},
	};
	const counterInput = {
		type: "counter" as const,
		target: query,
		counterUid: "charge",
		cost: 0.15,
	};
	return GameConfigSchema.parse({
		...base,
		meta: {
			...base.meta,
			board: {
				width: 3,
				height: 1,
			},
		},
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 1,
		})),
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				counters: [
					{
						uid: "energy",
						title: "Energy",
						initial: 1,
						min: 0,
						max: 5,
					},
				],
				lines: [
					{
						...constantLineConditions,
						uid: "self",
						title: "Work",
						input: [
							{
								type: "counter",
								target: {
									type: "self",
								},
								counterUid: "energy",
								cost: 1,
							},
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item",
													itemUid: "tool",
													quantity: {
														min: 1,
														max: 1,
													},
													placement: "drop",
													...constantOutcomeConditions,
												},
											],
										},
									],
								},
							],
						},
					},
					{
						...constantLineConditions,
						uid: "pair",
						title: "Split payments",
						input: [
							counterInput,
							counterInput,
						],
					},
					{
						...constantLineConditions,
						uid: "whole",
						title: "One whole payment",
						input: [
							{
								...counterInput,
								cost: 0.3,
							},
						],
					},
				],
				production: {
					maxQueueSize: 3,
					lines: [
						"self",
						"pair",
						"whole",
					].map((uid) => ({
						uid,
						lineUid: uid,
						runtimeMs: 100,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					})),
				},
			},
			water: {
				...base.items.water,
				counters: [
					{
						uid: "charge",
						title: "Charge",
						initial: 5.4,
						min: 5,
						max: 10,
						influences: [
							{
								uid: "reserve",
								title: "Protected reserve",
								conditionUid: "condition:always",
								modifier: {
									type: "counter-adjustment",
									bound: "min",
									adjust: 0.2,
								},
							},
						],
					},
				],
			},
		},
	});
};

export const changePayerCounterFx = Effect.fn("changePayerCounterFx")(function* (
	itemId: string,
	delta: number,
) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const changed = yield* applyCounterChangeFx({
				runtime,
				outcome: {
					type: "counter",
					counterUid: "charge",
					targets: [
						{
							itemId,
							itemUid: "water",
						},
					],
					delta,
				},
			});
			return [
				undefined,
				changed.runtime,
				changed.facts,
			] as const;
		}),
	);
});

export const removeBoardItemFx = Effect.fn("removeBoardItemFx")(function* (itemId: string) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const item = runtime.items.find(({ id }) => id === itemId);
			if (item === undefined || item.location.scope !== "board")
				throw new Error("Expected live fixture Item.");
			const removed = yield* forceRemoveRuntimeItemFx({
				item,
				origin: item.location,
				runtime,
			});
			return [
				undefined,
				removed.runtime,
				removed.facts,
			] as const;
		}),
	);
});
