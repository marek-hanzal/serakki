import { Effect } from "effect";
import { expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { attemptQueuedLineStartFx } from "~/production-job/fx/attemptQueuedLineStartFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	changePayerCounterFx,
	createCounterPaymentConfigFn,
	productionUidFn,
	locationFn,
	removeBoardItemFx,
} from "./CounterInputPayments.test/fixture";

it("pays the last Counter point only at start and preserves paid work through blocked output retries", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				id: "owner",
				itemUid: "forge",
				location: locationFn(0),
			});
			yield* spawnItemFx({
				id: "blocker",
				itemUid: "tool",
				location: locationFn(1),
			});
			yield* spawnItemFx({
				id: "other-blocker",
				itemUid: "tool",
				location: locationFn(2),
			});
			const input = {
				ownerItemId: owner.id,
				productionUid: productionUidFn("self"),
			};
			yield* enqueueLineFx(input);
			yield* enqueueLineFx(input);
			const queued = yield* readRuntimeFx();
			expect(queued.jobQueue).toHaveLength(2);
			expect(queued.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0].remainingMs).toBe(100);
			expect(started.jobQueue).toHaveLength(1);
			expect(started.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(0);
			const admission = yield* (yield* CommittedTransitionsFx).read;
			expect(admission.events.filter(({ type }) => type === "counter:changed")).toHaveLength(
				1,
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked.jobs[0].remainingMs).toBe(0);
			expect(blocked.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(0);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 300,
			});
			const retried = yield* readRuntimeFx();
			expect(retried.jobs).toEqual(blocked.jobs);
			expect(retried.items).toEqual(blocked.items);
			const retries = yield* (yield* CommittedTransitionsFx).read;
			expect(retries.events.some(({ type }) => type === "counter:changed")).toBe(false);
			yield* removeBoardItemFx("blocker");
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toHaveLength(0);
			expect(completed.jobQueue).toHaveLength(1);
			expect(completed.items.filter(({ item }) => item.uid === "tool")).toHaveLength(2);
			expect(completed.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(
				0,
			);
			expect(yield* Effect.result(enqueueLineFx(input))).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
					reason: "input-unavailable",
				},
			});
		}).pipe(
			useGameFx({
				config: createCounterPaymentConfigFn(),
			}),
		),
	);
});

it("replans one solvent payer per cost and pays the exact shared budget before consuming those payers", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				id: "owner",
				itemUid: "forge",
				location: locationFn(0),
			});
			// Reverse insertion order must not change the deterministic payer ordering.
			yield* spawnItemFx({
				id: "payer:b",
				itemUid: "water",
				location: locationFn(1),
			});
			yield* spawnItemFx({
				id: "payer:a",
				itemUid: "water",
				location: locationFn(2),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const before = yield* readRuntimeFx();
			expect(before.items.find(({ id }) => id === "payer:a")?.counters?.charge).toEqual({
				value: 5.4,
			});
			expect(
				yield* Effect.result(
					enqueueLineFx({
						ownerItemId: owner.id,
						productionUid: productionUidFn("whole"),
					}),
				),
			).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
					inputIndex: 0,
				},
			});
			expect(yield* readRuntimeFx()).toBe(before);
			const pair = {
				ownerItemId: owner.id,
				productionUid: productionUidFn("pair"),
			};
			const planned = yield* resolveLineRunFx({
				...pair,
				runtime: before,
			});
			expect(planned.plan?.input.slice(1)).toMatchObject([
				{
					type: "counter",
					itemId: "payer:a",
					cost: 0.15,
				},
				{
					type: "counter",
					itemId: "payer:b",
					cost: 0.15,
				},
			]);
			const request = yield* enqueueLineFx(pair);
			expect((yield* readRuntimeFx()).items).toEqual(before.items);
			yield* changePayerCounterFx("payer:a", -0.1);
			const spentElsewhere = yield* readRuntimeFx();
			const rejected = yield* attemptQueuedLineStartFx({
				requestId: request.id,
				runtime: spentElsewhere,
			});
			expect(rejected.type).toBe("blocked");
			expect(rejected.runtime).toBe(spentElsewhere);
			expect(spentElsewhere.jobs).toHaveLength(0);
			expect(
				spentElsewhere.items.find(({ id }) => id === "payer:b")?.counters?.charge.value,
			).toBe(5.4);
			yield* changePayerCounterFx("payer:a", 0.1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			const startTransition = yield* (yield* CommittedTransitionsFx).read;
			expect(
				startTransition.events.filter(({ type }) => type === "counter:changed"),
			).toHaveLength(2);
			for (const payerId of [
				"payer:a",
				"payer:b",
			]) {
				expect(started.items.some(({ id }) => id === payerId)).toBe(false);
				expect(startTransition.events).toContainEqual(
					expect.objectContaining({
						type: "item:removed",
						snapshot: expect.objectContaining({
							id: payerId,
							counters: {
								charge: {
									value: 5.25,
								},
							},
						}),
					}),
				);
			}
			const paid = yield* readRuntimeFx();
			const line = readProductionLineFn({
				item: owner.item,
				productionUid: pair.productionUid,
			});
			if (line === undefined) throw new Error("Expected Counter payment Production.");
			expect(
				(yield* readItemLineInputsFx({
					ownerItemId: owner.id,
					ownerItemUid: owner.item.uid,
					line,
					runtime: paid,
				})).slice(1),
			).toMatchObject([
				{
					type: "counter",
					paid: true,
					ready: true,
					available: undefined,
				},
				{
					type: "counter",
					paid: true,
					ready: true,
					available: undefined,
				},
			]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toHaveLength(0);
			expect(completed.items.map(({ id }) => id)).toEqual([
				owner.id,
			]);
		}).pipe(
			useGameFx({
				config: createCounterPaymentConfigFn(),
			}),
		),
	);
});
