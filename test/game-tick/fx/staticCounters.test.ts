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
import { createStaticCounterConfigFn } from "./staticCounters.test/fixture";

it("keeps definition-bounded Counter values across ordered Outcomes, save and replay", () => {
	Effect.runSync(
		Effect.gen(function* () {
			for (const [index, itemUid] of [
				"source",
				"target",
			].entries())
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
			const expected = {
				source: {
					energy: {
						value: 7,
					},
				},
				target: {
					energy: {
						value: 4,
					},
				},
			};
			for (const result of [
				first,
				reversed,
			])
				expect(
					Object.fromEntries(
						result.runtime.items.map((item) => [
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
			expect(
				Object.fromEntries(
					saved.items.map((item) => [
						item.id,
						item.counters,
					]),
				),
			).toEqual(expected);
			const corrupt = structuredClone(saved);
			const energy = corrupt.items.find(({ id }) => id === "source")?.counters?.energy;
			if (energy === undefined) throw new Error("Missing source Counter");
			energy.value = 10.01;
			expect(
				(yield* fromStateFx({
					state: corrupt,
				}).pipe(Effect.result))._tag,
			).toBe("Failure");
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
			).toEqual(expected);
			for (const result of [
				resumed,
				grouped,
			])
				expect(
					fromRuntimeFn({
						runtime: result.runtime,
					}),
				).toEqual(
					fromRuntimeFn({
						runtime: next.runtime,
					}),
				);
		}).pipe(
			useGameFx({
				config: createStaticCounterConfigFn(),
			}),
		),
	);
});
