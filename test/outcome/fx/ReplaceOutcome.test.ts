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
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { prepareFx, locationFn, order } from "./OrderOutcome.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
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
						defaultProductionByOwnerItemId: {
							near: "recipe:slow",
						},
						items: runtime.items.map((item) =>
							item.id === "near"
								? {
										...item,
										interactionSequence: 19,
										reactionSequence: 12,
										movementHoldId: "old-gesture",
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
				value: 5,
				min: 0,
			},
		},
	});
	expect(successor?.revision).not.toBe(
		result.before.items.find(({ id }) => id === "near")?.revision,
	);
	expect(successor?.interactionSequence).toBeUndefined();
	expect(successor?.reactionSequence).toBeUndefined();
	expect(successor?.movementHoldId).toBeUndefined();
	expect(successor?.inventories).toBeUndefined();
	expect(result.after.runtime.defaultProductionByOwnerItemId).toEqual({});
	expect(result.after.runtime.jobQueue).toEqual([]);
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
								query: {
									selector: {
										type: "item",
										itemUid: "forge",
									},
									distance: "self",
								},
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
							...constantOutcomeConditions,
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

it("rolls full-Board buffered cleanup back, then returns the exact material beside the same-cell successor", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			const ticket = (yield* readRuntimeFx()).items.find(({ id }) => id === "ticket")!;
			yield* bufferInputMaterialForTestFx({
				ownerItemId: "near",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "recipe:slow",
				}),
				inputIndex: 2,
				sourceItemId: ticket.id,
				sourceItemRevision: ticket.revision,
			});
			yield* fillBoardFx();
			const before = yield* (yield* CommittedTransitionsFx).read;
			const blocked = yield* Effect.result(
				applyFx([
					[
						replacement,
					],
				]),
			);
			const afterBlock = yield* (yield* CommittedTransitionsFx).read;
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const filler = runtime.items.find(({ id }) => id === "filler:0:1")!;
					const removed = yield* forceRemoveRuntimeItemFx({
						item: filler,
						origin: locationFn(0, 1),
						runtime,
					});
					return [
						undefined,
						removed.runtime,
						removed.facts,
					] as const;
				}),
			);
			yield* applyFx([
				[
					replacement,
				],
			]);
			return {
				before,
				blocked,
				afterBlock,
				after: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(Result.isFailure(result.blocked)).toBe(true);
	if (Result.isFailure(result.blocked))
		expect(result.blocked.failure._tag).toBe("PlacementUnavailableError");
	expect(result.afterBlock).toBe(result.before);
	expect(result.after.items.some(({ id }) => id === "near")).toBe(false);
	expect(result.after.items.find(({ id }) => id === "ticket")?.location).toEqual(
		locationFn(0, 1),
	);
	expect(
		result.after.items.find(({ id, item }) => item.uid === "forge" && id !== "far")?.location,
	).toEqual(locationFn(1));
});
