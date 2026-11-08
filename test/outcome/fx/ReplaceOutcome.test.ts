import {
	config,
	replacement,
	selfOrder,
	applyFx,
	fillBoardFx,
	laterSelfOutcomes,
} from "./ReplaceOutcome.test/fixture";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { prepareFx, locationFn, order } from "./OrderOutcome.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";

it("hard-replaces even the same definition on a full Board and keeps dead Self fixed across rolls and save/load", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			yield* fillBoardFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "near"
								? {
										...item,
										interactionSequence: 19,
										counters: {
											coins: {
												min: 0,
												value: 1,
											},
										},
									}
								: item,
						),
					},
				] as const),
			);
			const before = yield* readRuntimeFx();
			yield* applyFx([
				[
					replacement,
				],
				laterSelfOutcomes,
			]);
			const after = yield* (yield* CommittedTransitionsFx).read;
			const hydrated = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: after.runtime,
				}),
			});
			return {
				before,
				after,
				hydrated,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const successor = result.after.runtime.items.find(
		({ id, item }) => item.uid === "forge" && id !== "far",
	);
	expect(result.after.runtime.items).toHaveLength(result.before.items.length);
	expect(result.after.runtime.items.some(({ id }) => id === "near")).toBe(false);
	expect(successor).toMatchObject({
		location: locationFn(1),
		counters: {
			coins: {
				min: 0,
				value: 5,
			},
		},
	});
	expect(successor?.revision).not.toBe(
		result.before.items.find(({ id }) => id === "near")?.revision,
	);
	expect(successor?.interactionSequence).toBeUndefined();
	expect(successor?.itemHoldId).toBeUndefined();
	expect(successor?.inventories).toBeUndefined();

	expect(result.after.events.map(({ type }) => type)).toEqual([
		"item:removed",
		"item:spawned",
	]);
	expect(
		fromRuntimeFn({
			runtime: result.hydrated,
		}),
	).toEqual(
		fromRuntimeFn({
			runtime: result.after.runtime,
		}),
	);
});

it("keeps dead Self Order a no-op while an exact pinned Query and a later capacity block roll replacement back", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			const before = yield* readRuntimeFx();
			const queried = yield* Effect.result(
				applyFx([
					[
						replacement,
						{
							...order,
							target: {
								type: "query",
								itemUid: "forge",
								distance: "self",
							},
						},
					],
				]),
			);
			const afterQuery = yield* readRuntimeFx();
			const blocked = yield* Effect.result(
				applyFx([
					[
						replacement,
						selfOrder,
					],
					[
						{
							type: "item",
							subject: "item",
							itemUid: "tool",
							quantity: {
								min: 20,
								max: 20,
							},
							placement: "drop",
						},
					],
				]),
			);
			return {
				before,
				queried,
				afterQuery,
				blocked,
				after: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(Result.isFailure(result.queried)).toBe(true);
	if (Result.isFailure(result.queried))
		expect(result.queried.failure._tag).toBe("OrderUnavailableError");
	expect(result.afterQuery).toBe(result.before);
	expect(Result.isFailure(result.blocked)).toBe(true);
	if (Result.isFailure(result.blocked))
		expect(result.blocked.failure._tag).toBe("PlacementUnavailableError");
	expect(result.after).toBe(result.before);
});

it("replaces on a full Board while preserving an independent peer beside the fresh same-cell successor", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			const ticket = (yield* readRuntimeFx()).items.find(({ id }) => id === "ticket")!;
			yield* fillBoardFx();
			const before = yield* (yield* CommittedTransitionsFx).read;
			yield* applyFx([
				[
					replacement,
				],
			]);
			return {
				before,
				ticket,
				after: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.after.items.some(({ id }) => id === "near")).toBe(false);
	expect(result.after.items.find(({ id }) => id === "ticket")).toBe(result.ticket);
	expect(
		result.after.items.find(({ id, item }) => item.uid === "forge" && id !== "far")?.location,
	).toEqual(locationFn(1));
});

// Destructive transfer must preserve the live value/bounds, rollback, and table isolation.
it("transfers only explicit Counter receipts from live pre-Replace Self and preserves them through restore", () => {
	const transferConfig = structuredClone(config);
	transferConfig.counters.push({
		uid: "new",
		title: "New",
	});
	transferConfig.items.tool.counters = [
		{
			uid: "coins",
			initial: 100,
			min: 0,
			max: 100,
		},
		{
			uid: "new",
			initial: 9,
			min: 0,
			max: 10,
		},
	];
	const transfer = {
		type: "counter-transfer",
		counterUid: "coins",
	} as const;
	const sequence = [
		{
			type: "counter",
			counterUid: "coins",
			delta: -5,
		} as const,
		{
			...replacement,
			itemUid: "tool",
		},
		transfer,
		{
			type: "counter-transfer",
			counterUid: "new",
		} as const,
		{
			type: "counter",
			counterUid: "coins",
			delta: 50,
		} as const,
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "near"
								? {
										...item,
										counters: {
											coins: {
												value: 10,
												min: 0,
												max: 80,
											},
										},
									}
								: item,
						),
					},
				] as const),
			);
			const before = yield* readRuntimeFx();
			const blocked = yield* Effect.result(
				applyFx([
					[
						...sequence,
						{
							type: "item",
							subject: "item",
							itemUid: "tool",
							quantity: {
								min: 20,
								max: 20,
							},
							placement: "drop",
						},
					],
				]),
			);
			const rolledBack = yield* readRuntimeFx();
			yield* applyFx([
				sequence,
			]);
			const after = yield* readRuntimeFx();
			yield* applyFx([
				[
					transfer,
				],
			]);
			const isolated = yield* readRuntimeFx();
			const restored = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: after,
				}),
			});
			return {
				before,
				blocked,
				rolledBack,
				after,
				isolated,
				restored,
			};
		}).pipe(
			useGameFx({
				config: transferConfig,
			}),
		),
	);
	expect(Result.isFailure(result.blocked)).toBe(true);
	expect(result.rolledBack).toBe(result.before);
	const successor = result.after.items.find(
		({ item, id }) => item.uid === "tool" && !result.before.items.some((old) => old.id === id),
	);
	expect(successor?.counters).toEqual({
		coins: {
			value: 5,
			min: 0,
			max: 80,
		},
		new: {
			value: 9,
			min: 0,
			max: 10,
		},
	});
	expect(result.isolated).toBe(result.after);
	expect(
		fromRuntimeFn({
			runtime: result.restored,
		}),
	).toEqual(
		fromRuntimeFn({
			runtime: result.after,
		}),
	);
});
