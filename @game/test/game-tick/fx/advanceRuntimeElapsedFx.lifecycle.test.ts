import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { JobTestUids as U, outputJobConfigFn } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";

const T = {
	output: 14,
	energy: 201,
} as const;

it.effect(
	"publishes a temporary item only across split boundaries and settles grouped advances identically",
	() =>
		Effect.gen(function* () {
			const config = outputJobConfigFn({
				items: [
					{
						uid: T.output,
						counters: [
							{
								uid: T.energy,
								initial: 5,
								min: 0,
								max: 10,
							},
						],
						interval: [
							{
								uid: 211,
								intervalMs: 100,
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: T.energy,
										delta: -1,
									},
									{
										type: "remove",
									},
								],
							},
						],
					},
				],
				line: {
					runtimeMs: 100,
					outcome: {
						type: "sequence",
						outcome: [
							{
								subject: "item",
								type: "item",
								itemUid: T.output,
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
							},
						],
					},
				},
			});
			config.counters = [
				{
					uid: T.energy,
					title: "Energy",
				},
			];
			const home = config.spaces.find(({ uid }) => uid === U.home);
			if (home === undefined) throw new Error("Transient lifetime fixture lost its home.");
			home.board = [
				{
					itemUid: U.forge,
					x: 0,
					y: 0,
				},
			];
			const run = (steps: readonly number[]) =>
				Effect.gen(function* () {
					const engine = yield* createDropFixtureFx(config);
					const owner = engine.readCheckpointFn().state.items[0];
					if (owner === undefined)
						throw new Error("Transient lifetime fixture lost its owner.");
					engine.resultFn(engine.startLineFn(owner.id, U.line));
					expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(100);
					const previousBoard = engine.observeBoardFn();
					let sequence = engine.readCheckpointFn().sequence;
					const commits = [];
					for (const elapsedMs of steps) {
						const reply = engine.advanceFn(elapsedMs / 100);
						expect(reply.outcome.kind).toBe("ok");
						expect(reply.sequence).toBe(sequence + 1);
						sequence = reply.sequence;
						commits.push({
							sequence,
							items: engine.readCheckpointFn().state.items,
							// Unconsumed hints accumulate from the observation through this commit.
							hints: engine.viewFn(previousBoard).hints,
						});
					}
					return {
						owner,
						state: engine.readCheckpointFn().state,
						commits,
					};
				});
			const split = yield* Effect.scoped(
				run([
					100,
					100,
				]),
			);
			const grouped = yield* Effect.scoped(
				run([
					200,
				]),
			);
			expect(grouped.state).toEqual(split.state);
			expect(split.state.items).toMatchObject([
				{
					id: split.owner.id,
					itemUid: U.forge,
				},
			]);
			expect(split.state.jobs).toEqual([]);
			expect(split.commits).toHaveLength(2);
			expect(grouped.commits).toHaveLength(1);
			expect(
				split.commits[0]?.items.find(({ itemUid }) => itemUid === T.output)?.counters,
			).toEqual({
				[T.energy]: {
					min: 0,
					max: 10,
					value: 5,
				},
			});
			expect(split.commits[1]?.items.some(({ itemUid }) => itemUid === T.output)).toBe(false);
			expect(grouped.commits[0]?.items).toEqual(split.commits[1]?.items);
			const outputId = split.commits[0]?.items.find(({ itemUid }) => itemUid === T.output)?.id;
			const audioFn = (hints: NonNullable<(typeof split.commits)[number]>["hints"] = []) =>
				hints.flatMap((hint) => (hint.kind === "audio" ? [hint.event] : []));
			const placedFn = (hints: NonNullable<(typeof split.commits)[number]>["hints"] = []) =>
				hints.flatMap((hint) => (hint.kind === "placement-origin" ? [hint.item.itemId] : []));
			expect(placedFn(split.commits[0]?.hints)).toEqual([
				outputId,
			]);
			expect(audioFn(split.commits[0]?.hints)).toContain("item:spawned");
			expect(audioFn(split.commits[1]?.hints)).toContain("item:disappeared");
			// Born and retired inside one grouped commit, the Item publishes neither birth nor departure.
			expect(placedFn(grouped.commits[0]?.hints)).toEqual([]);
			expect(audioFn(grouped.commits[0]?.hints)).toEqual([
				"job:completed",
			]);
		}),
);
