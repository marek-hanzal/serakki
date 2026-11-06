import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { applyCounterChangeFx } from "~/counter/fx/applyCounterChangeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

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
		itemUid: "water",
		distance: "far" as const,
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
			defaultSpaceSize: {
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
						min: {
							base: 0,
						},
						max: {
							base: 5,
						},
					},
				],
				production: {
					maxQueueSize: 3,
					lines: [
						{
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
													},
												],
											},
										],
									},
								],
							},
						},
						{
							uid: "pair",
							title: "Split payments",
							input: [
								counterInput,
								counterInput,
							],
						},
						{
							uid: "whole",
							title: "One whole payment",
							input: [
								{
									...counterInput,
									cost: 0.3,
								},
							],
						},
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: {
							base: 100,
						},
						ui: "default",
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
						min: {
							base: 5,
							influences: [
								{
									uid: "reserve",
									title: "Protected reserve",
									conditionUid: "condition:daytime",
									modifier: {
										type: "adjustment",
										adjust: 0.2,
									},
								},
							],
						},
						max: {
							base: 10,
						},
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
