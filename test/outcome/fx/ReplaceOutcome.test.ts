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
import { prepareFx, locationFn, order, OrderTestUids as O } from "./OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

it("hard-replaces even the same definition on a full Board and keeps dead Self fixed across rolls and save/load", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const roles = yield* prepareFx();
			yield* fillBoardFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === roles.near.id
								? {
										...item,
										counters: {
											[O.coins]: {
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
			yield* applyFx(roles.near.id, [
				[
					replacement,
				],
				laterSelfOutcomes,
			]);
			const after = yield* (yield* CommittedTransitionsFx).read;
			return {
				roles,
				before,
				after,
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const successor = result.after.runtime.items.find(
		({ id, item }) => item.uid === U.forge && id !== result.roles.far.id,
	);
	expect(result.after.runtime.items).toHaveLength(result.before.items.length);
	expect(result.after.runtime.items.some(({ id }) => id === result.roles.near.id)).toBe(false);
	expect(successor).toMatchObject({
		location: locationFn(result.after.runtime, 1),
		counters: {
			[O.coins]: {
				min: 0,
				value: 5,
			},
		},
	});
	expect(successor?.revision).not.toBe(
		result.before.items.find(({ id }) => id === result.roles.near.id)?.revision,
	);
	expect(successor?.itemHoldId).toBeUndefined();
	expect(result.after.runtime.spaces.some(({ ownerId }) => ownerId === successor?.id)).toBe(
		false,
	);
	expect(result.after.events.map(({ type }) => type)).toEqual([
		"item:removed",
		"item:spawned",
	]);
	const checkpoint = CheckpointSchema.parse(JSON.parse(JSON.stringify(result.checkpoint)));
	const hydrated = Effect.runSync(
		Effect.gen(function* () {
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(checkpoint);
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
	expect(
		fromRuntimeFn({
			runtime: hydrated,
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
			const roles = yield* prepareFx();
			const before = yield* readRuntimeFx();
			const queried = yield* Effect.result(
				applyFx(roles.near.id, [
					[
						replacement,
						{
							...order,
							target: {
								type: "query",
								itemUid: U.forge,
								distance: "self",
							},
						},
					],
				]),
			);
			const afterQuery = yield* readRuntimeFx();
			const blocked = yield* Effect.result(
				applyFx(roles.near.id, [
					[
						replacement,
						selfOrder,
					],
					[
						{
							type: "item",
							subject: "item",
							itemUid: U.tool,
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
			const roles = yield* prepareFx();
			const ticket = (yield* readRuntimeFx()).items.find(({ id }) => id === roles.ticket.id)!;
			yield* fillBoardFx();
			const before = yield* (yield* CommittedTransitionsFx).read;
			yield* applyFx(roles.near.id, [
				[
					replacement,
				],
			]);
			return {
				roles,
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
	expect(result.after.items.some(({ id }) => id === result.roles.near.id)).toBe(false);
	expect(result.after.items.find(({ id }) => id === result.roles.ticket.id)).toBe(result.ticket);
	expect(
		result.after.items.find(
			({ id, item }) => item.uid === U.forge && id !== result.roles.far.id,
		)?.location,
	).toEqual(locationFn(result.after, 1));
});

// Destructive transfer must preserve the live value/bounds, rollback, and table isolation.
it("transfers only explicit Counter receipts from live pre-Replace Self and preserves them through restore", () => {
	const transferConfig = structuredClone(config);
	transferConfig.counters.push({
		uid: 207,
		title: "New",
	});
	transferConfig.items[U.tool].counters = [
		{
			uid: O.coins,
			initial: 100,
			min: 0,
			max: 100,
		},
		{
			uid: 207,
			initial: 9,
			min: 0,
			max: 10,
		},
	];
	const transfer = {
		type: "counter-transfer",
		counterUid: O.coins,
	} as const;
	const sequence = [
		{
			type: "counter",
			counterUid: O.coins,
			delta: -5,
		} as const,
		{
			...replacement,
			itemUid: U.tool,
		},
		transfer,
		{
			type: "counter-transfer",
			counterUid: 207,
		} as const,
		{
			type: "counter",
			counterUid: O.coins,
			delta: 50,
		} as const,
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			const roles = yield* prepareFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === roles.near.id
								? {
										...item,
										counters: {
											[O.coins]: {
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
				applyFx(roles.near.id, [
					[
						...sequence,
						{
							type: "item",
							subject: "item",
							itemUid: U.tool,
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
			yield* applyFx(roles.near.id, [
				sequence,
			]);
			const after = yield* readRuntimeFx();
			yield* applyFx(roles.near.id, [
				[
					transfer,
				],
			]);
			const isolated = yield* readRuntimeFx();
			return {
				before,
				blocked,
				rolledBack,
				after,
				isolated,
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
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
		({ item, id }) => item.uid === U.tool && !result.before.items.some((old) => old.id === id),
	);
	expect(successor?.counters).toEqual({
		[O.coins]: {
			value: 5,
			min: 0,
			max: 80,
		},
		[207]: {
			value: 9,
			min: 0,
			max: 10,
		},
	});
	expect(result.isolated).toBe(result.after);
	const checkpoint = CheckpointSchema.parse(JSON.parse(JSON.stringify(result.checkpoint)));
	const restored = Effect.runSync(
		Effect.gen(function* () {
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(checkpoint);
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config: transferConfig,
				checkpoint,
			}),
		),
	);
	expect(
		fromRuntimeFn({
			runtime: restored,
		}),
	).toEqual(
		fromRuntimeFn({
			runtime: result.after,
		}),
	);
});
