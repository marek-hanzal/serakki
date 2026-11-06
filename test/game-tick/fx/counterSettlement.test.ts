import { createCounterSettlementConfigFn } from "./counterSettlement.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("settles mutually dependent Counter limits from one post-outcome snapshot and preserves feedback across save and replay", () => {
	const config = createCounterSettlementConfigFn();
	Effect.runSync(
		Effect.gen(function* () {
			for (const [index, itemUid] of [
				"source",
				"target",
			].entries()) {
				yield* spawnItemFx({
					id: itemUid,
					itemUid,
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: index,
							y: 0,
						},
					},
				});
			}
			yield* enqueueDefaultLineFx({
				ownerItemId: "source",
			});
			const seed = yield* readRuntimeFx();
			const first = yield* replayRuntimeStepsFx({
				runtime: seed,
				elapsedMs: 100,
			});
			const reversed = yield* replayRuntimeStepsFx({
				runtime: {
					...seed,
					items: [
						...seed.items,
					].reverse(),
				},
				elapsedMs: 100,
			});
			// Equal Influence UIDs belong to separate Counters, never to an Item-wide cache.
			const capacity = {
				min: 0,
				max: 19,
				value: 19,
			};
			const expected = {
				source: {
					capacity,
					reserve: {
						min: 0,
						max: 4,
						value: 4,
					},
					energy: {
						min: 0,
						max: 3,
						value: 3,
					},
				},
				target: {
					capacity,
					reserve: {
						min: 0,
						max: 4,
						value: 4,
					},
					energy: {
						min: 0,
						max: 4,
						value: 4,
					},
				},
			};
			expect(
				Object.fromEntries(
					first.runtime.items.map((item) => [
						item.id,
						item.counters,
					]),
				),
			).toEqual(expected);
			expect(
				Object.fromEntries(
					reversed.runtime.items.map((item) => [
						item.id,
						item.counters,
					]),
				),
			).toEqual(expected);
			expect(first.runtime.time).toBe(720.0375);
			expect(first.runtime.jobs).toEqual([]);
			expect(first.runtime.jobQueue).toEqual([]);

			const saved = (yield* decodeSerakkiSaveFx(
				encodeSerakkiSaveFn({
					version: "1.0",
					state: fromRuntimeFn({
						runtime: first.runtime,
					}),
				}),
			)).state;
			const hydrated = yield* fromStateFx({
				state: saved,
			});
			expect(
				fromRuntimeFn({
					runtime: hydrated,
				}),
			).toEqual(saved);

			const next = yield* replayRuntimeStepsFx({
				runtime: first.runtime,
				elapsedMs: 100,
			});
			const resumed = yield* replayRuntimeStepsFx({
				runtime: hydrated,
				elapsedMs: 100,
			});
			const grouped = yield* replayRuntimeStepsFx({
				runtime: seed,
				elapsedMs: 200,
			});
			expect(
				Object.fromEntries(
					next.runtime.items.map((item) => [
						item.id,
						item.counters,
					]),
				),
			).toEqual({
				source: {
					capacity,
					reserve: {
						min: 0,
						max: 10,
						value: 4,
					},
					energy: {
						min: 0,
						max: 10,
						value: 3,
					},
				},
				target: {
					capacity,
					reserve: {
						min: 0,
						max: 10,
						value: 4,
					},
					energy: {
						min: 0,
						max: 10,
						value: 4,
					},
				},
			});
			expect(
				fromRuntimeFn({
					runtime: resumed.runtime,
				}),
			).toEqual(
				fromRuntimeFn({
					runtime: next.runtime,
				}),
			);
			expect(
				fromRuntimeFn({
					runtime: grouped.runtime,
				}),
			).toEqual(
				fromRuntimeFn({
					runtime: next.runtime,
				}),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
