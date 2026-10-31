import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyItemOutcomeFx } from "~/outcome/fx/applyItemOutcomeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import {
	configFn,
	itemOutcome,
	origin,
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
				yield* spawnOwnerFx();
				yield* enqueueDefaultLineFx({
					ownerItemId: "owner-live",
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				const ready = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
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
		expect(result.ready.jobQueue).toEqual([]);
		expect(result.retried).toEqual({
			...result.ready,
			time: expect.closeTo(result.ready.time + 0.075, 4),
		});
		expect(result.retried.items.map(({ item }) => item.uid)).toEqual([
			"owner",
		]);
	});

	it.each([
		undefined,
		"discard",
	] as const)("draws and allocates only admitted instances with overflow %s", (overflow) => {
		let identities = 0;
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const runtime = yield* readRuntimeFx();
				const attempt = yield* applyItemOutcomeFx({
					drop: {
						type: "item",
						itemUid: "reward",
						placement: "random",
						quantity: hugeQuantity,
					},
					origin,
					overflow,
					runtime,
				}).pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Effect.sync(() => `capacity:${++identities}`),
					),
					Effect.result,
				);
				return {
					attempt,
					nextRandom: yield* Random.next,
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
		if (overflow === undefined) {
			expect(result.attempt).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "PlacementUnavailableError",
					quantity: hugeQuantity,
					remainingQuantity: hugeQuantity - 2,
				},
			});
			expect(result.nextRandom).toBe(0.9);
			expect(identities).toBe(0);
			return;
		}
		if (result.attempt._tag !== "Success") throw new Error("Expected forced placement.");
		const [placement, runtime, discarded] = result.attempt.success;
		expect(placement.spawn.map(({ location }) => location.position.x)).toEqual([
			2,
			1,
		]);
		expect(runtime.items).toHaveLength(3);
		expect(discarded).toEqual([
			{
				itemUid: "reward",
				quantity: hugeQuantity - 2,
				reason: "board:full",
			},
		]);
		expect(result.nextRandom).toBe(0.123);
		expect(identities).toBe(4);
	});

	it("blocks an oversized Drop after Remove without allocating or publishing partial removal", () => {
		let identities = 0;
		const removalOutcome = tableFn([
			{
				type: "remove",
				...constantOutcomeConditions,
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
				const attempt = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const resolved = yield* resolveOutcomeTableFx({
							definitions: owner.item,
							ownerItemId: owner.id,
							origin,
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
				).pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Effect.sync(() => `capacity:${++identities}`),
					),
					Random.withSeed("huge-remove-outcome"),
					Effect.result,
				);
				return {
					attempt,
					before,
					after: yield* transitions.read,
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
				quantity: hugeQuantity,
				remainingQuantity: hugeQuantity - 3,
			},
		});
		expect(identities).toBe(0);
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.items.map(({ id }) => id)).toEqual([
			"owner-live",
		]);
	});
});
