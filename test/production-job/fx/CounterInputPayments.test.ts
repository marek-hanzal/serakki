import { Effect } from "effect";
import { expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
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
			yield* startProductionLineFx(input);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0].remainingMs).toBe(100);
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
			expect(completed.items.filter(({ item }) => item.uid === "tool")).toHaveLength(2);
			expect(completed.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(
				0,
			);
			expect(yield* Effect.result(startProductionLineFx(input))).toMatchObject({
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

it("checks the complete Self budget again and pays every Counter cost before consuming materials", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				id: "owner",
				itemUid: "forge",
				location: locationFn(0),
			});
			for (const [index, id] of [
				"material:a",
				"material:b",
			].entries())
				yield* spawnItemFx({
					id,
					itemUid: "water",
					location: locationFn(index + 1),
				});
			const before = yield* readRuntimeFx();
			expect(
				yield* Effect.result(
					startProductionLineFx({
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
					itemId: owner.id,
					cost: 0.1,
				},
				{
					type: "counter",
					itemId: owner.id,
					cost: 0.1,
				},
			]);
			yield* changePayerCounterFx(owner.id, -0.1);
			const spentElsewhere = yield* readRuntimeFx();
			expect(yield* startProductionLineFx(pair).pipe(Effect.result)).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
					inputIndex: 2,
				},
			});
			expect(yield* readRuntimeFx()).toBe(spentElsewhere);
			expect(spentElsewhere.jobs).toHaveLength(0);
			expect(spentElsewhere.items).toHaveLength(3);
			yield* changePayerCounterFx(owner.id, 0.1);
			yield* startProductionLineFx(pair);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.items.map(({ id }) => id)).toEqual([
				owner.id,
			]);
			expect(started.items[0].counters?.charge.value).toBe(5.2);
			const startTransition = yield* (yield* CommittedTransitionsFx).read;
			expect(
				startTransition.events.filter(({ type }) => type === "counter:changed"),
			).toHaveLength(2);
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
					runtime: started,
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
			expect(completed.items[0].counters?.charge.value).toBe(5.2);
		}).pipe(
			useGameFx({
				config: createCounterPaymentConfigFn(),
			}),
		),
	);
});
