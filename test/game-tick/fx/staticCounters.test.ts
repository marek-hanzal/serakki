import { Effect } from "effect";
import { expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	StaticCounterTestUids as C,
	createStaticCounterConfigFn,
} from "./staticCounters.test/fixture";

it("keeps definition-bounded Counter values across ordered Outcomes, save and replay", () => {
	const config = createStaticCounterConfigFn();
	const initial = Effect.runSync(
		Effect.gen(function* () {
			const owners = yield* Effect.forEach(
				[
					U.source,
					U.target,
				],
				(itemUid, index) =>
					spawnItemFx({
						itemUid,
						spaceUid: U.home,
						position: {
							x: index,
							y: 0,
						},
					}),
			);
			yield* startActionLineFx({
				ownerItemId: owners[0]!.id,
			});
			return {
				owners,
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const expected = {
		[initial.owners[0]!.id]: {
			[C.energy]: {
				min: 0,
				max: 10,
				value: 7,
			},
		},
		[initial.owners[1]!.id]: {
			[C.energy]: {
				min: -5,
				max: 4,
				value: 0,
			},
		},
	};
	// Each alternative starts from the same complete checkpoint, including the revision issuer.
	const replayFn = (checkpoint: CheckpointSchema.Type, elapsedMs: number, reversed = false) =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* modifyRuntimeFx((runtime) =>
					replayRuntimeStepsFx({
						runtime: reversed
							? {
									...runtime,
									items: [
										...runtime.items,
									].reverse(),
								}
							: runtime,
						elapsedMs,
					}).pipe(
						Effect.map(
							(result) =>
								[
									undefined,
									result.runtime,
									result.facts,
								] as const,
						),
					),
				);
				return yield* (yield* RuntimeStoreFx).readCheckpoint;
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
	const first = replayFn(initial.checkpoint, 100);
	const reversed = replayFn(initial.checkpoint, 100, true);
	for (const result of [
		first,
		reversed,
	])
		expect(
			Object.fromEntries(
				result.state.items.map((item) => [
					item.id,
					item.counters,
				]),
			),
		).toEqual(expected);
	expect(first.state.time).toBe(720.0375);
	expect(first.state.jobs).toEqual([]);
	const saved = Effect.runSync(
		decodeSerakkiSaveFx(
			encodeSerakkiSaveFn({
				version: "1.0",
				checkpoint: first,
			}),
		),
	).checkpoint;
	expect(saved).toEqual(first);
	Effect.runSync(
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const restored = yield* fromStateFx({
				state: saved.state,
			});
			expect(
				fromRuntimeFn({
					runtime: restored,
				}),
			).toEqual(saved.state);
			expect(yield* store.readCheckpoint).toEqual(saved);
			expect(
				Object.fromEntries(
					restored.items.map((item) => [
						item.id,
						item.counters,
					]),
				),
			).toEqual(expected);
			const corrupt = structuredClone(saved.state);
			const energy = corrupt.items.find(({ id }) => id === initial.owners[0]!.id)?.counters?.[
				C.energy
			];
			if (energy === undefined) throw new Error("Missing source Counter");
			energy.value = 10.01;
			expect(
				(yield* fromStateFx({
					state: corrupt,
				}).pipe(Effect.result))._tag,
			).toBe("Failure");
		}).pipe(
			useGameFx({
				config,
				checkpoint: saved,
			}),
		),
	);
	const next = replayFn(first, 100);
	const resumed = replayFn(saved, 100);
	const grouped = replayFn(initial.checkpoint, 200);
	expect(
		Object.fromEntries(
			next.state.items.map((item) => [
				item.id,
				item.counters,
			]),
		),
	).toEqual(expected);
	for (const result of [
		resumed,
		grouped,
	]) {
		expect(result.state).toEqual(next.state);
		expect(result.identityCursor).toBe(next.identityCursor);
		expect(result.random).toEqual(next.random);
	}
});
