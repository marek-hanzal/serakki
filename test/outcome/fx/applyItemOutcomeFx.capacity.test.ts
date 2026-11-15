import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyItemOutcomeFx } from "~/outcome/fx/applyItemOutcomeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";

import {
	configFn,
	itemOutcome,
	originFn,
	SettlementTestUids as uids,
	spawnOwnerFx,
	tableFn,
} from "./OutcomeSettlement.test/fixture";

const hugeQuantity = 4_294_967_296;
const outcome = tableFn([
	{
		...itemOutcome,
		placement: "random",
		quantity: {
			min: hugeQuantity,
			max: hugeQuantity,
		},
	},
]);

describe("random Item outcome capacity", () => {
	it("keeps an oversized ordinary completion ready through repeated Tick retries", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* startActionLineFx({
					ownerItemId: owner.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const ready = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return {
					ready,
					retried: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.ready.jobs).toHaveLength(1);
		expect(result.ready.jobs[0]?.remainingMs).toBe(0);

		expect(result.retried).toEqual({
			...result.ready,
			time: expect.closeTo(result.ready.time + 0.075, 4),
		});
		expect(result.retried.items.map(({ item }) => item.uid)).toEqual([
			uids.owner,
		]);
	});

	it("rejects oversized placement before drawing randomness or allocating identities", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const runtime = yield* readRuntimeFx();
				const allocator = yield* RuntimeIdAllocatorFx;
				const beforeCursor = yield* allocator.readCursor;
				const attempt = yield* applyItemOutcomeFx({
					drop: {
						type: "item",
						itemUid: uids.reward,
						placement: "random",
						quantity: hugeQuantity,
					},
					origin: originFn(runtime),
					runtime,
				}).pipe(Effect.result);
				return {
					attempt,
					nextRandom: yield* Random.next,
					beforeCursor,
					afterCursor: yield* allocator.readCursor,
				};
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.9,
						0.4,
						0.123,
					]),
				),
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.attempt).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "PlacementUnavailableError",
				reason: "board:full",
			},
		});
		expect(result.nextRandom).toBe(0.9);
		expect(result.afterCursor).toBe(result.beforeCursor);
	});

	it("blocks an oversized Drop after Remove without allocating or publishing partial removal", () => {
		const removalOutcome = tableFn([
			{
				type: "remove",
			},
			{
				...itemOutcome,
				placement: "random",
				quantity: {
					min: hugeQuantity,
					max: hugeQuantity,
				},
			},
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const store = yield* RuntimeStoreFx;
				const beforeCheckpoint = yield* store.readCheckpoint;
				const attempt = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const resolved = yield* resolveOutcomeTableFx({
							definitions: owner.item,
							ownerItemId: owner.id,
							origin: originFn(runtime),
							outcome: removalOutcome,
						});
						const applied = yield* applyOutcomeTableFx({
							outcome: resolved,
							runtime,
						});
						if (applied.type === "block") return yield* Effect.fail(applied.error);
						return [
							undefined,
							applied.runtime,
							[
								{
									type: "outcome:applied" as const,
									originItemId: owner.id,
									effects: applied.effects,
								},
							],
						] as const;
					}),
				).pipe(Effect.result);
				return {
					attempt,
					before,
					after: yield* transitions.read,
					beforeCheckpoint,
					afterCheckpoint: yield* store.readCheckpoint,
					ownerId: owner.id,
				};
			}).pipe(
				useGameFx({
					config: configFn(removalOutcome),
				}),
			),
		);
		expect(result.attempt).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "PlacementUnavailableError",
				reason: "board:full",
			},
		});
		expect(result.afterCheckpoint.identityCursor).toBe(result.beforeCheckpoint.identityCursor);
		expect(result.afterCheckpoint.random).toEqual(result.beforeCheckpoint.random);
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.items.map(({ id }) => id)).toEqual([
			result.ownerId,
		]);
	});
});
