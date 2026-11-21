import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U, outputJobConfigFn } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { z } from "zod";

const T = {
	output: 14,
	energy: 201,
} as const;

it.effect(
	"publishes a temporary item's lifecycle only across boundaries exposing its identity",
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
					const engine = yield* createStartedEngineFixtureFx({
						config: prepareGameConfigFn(config),
					});
					const owner = engine.readCheckpointFn().state.items[0];
					if (owner === undefined)
						throw new Error("Transient lifetime fixture lost its owner.");
					engine.resultFn(engine.startLineFn(owner.id, U.line));
					expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(100);
					let sequence = engine.readCheckpointFn().sequence;
					const commits = [];
					for (const elapsedMs of steps) {
						const reply = engine.advanceFn(elapsedMs / 100);
						expect(reply.outcome.kind).toBe("ok");
						expect(reply.sequence).toBe(sequence + 1);
						sequence = reply.sequence;
						commits.push({
							sequence,
							events: z
								.object({
									type: z.string(),
								})
								.catchall(z.unknown())
								.array()
								.parse(reply.events),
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
			const spawned = split.commits[0]?.events.find((event) =>
				isMatching(
					{
						type: "item:spawned",
						itemUid: T.output,
					},
					event,
				),
			);
			if (spawned === undefined)
				throw new Error("Expected the split commit to expose the Item.");
			expect(
				split.commits[1]?.events.filter((event) => event.type === "counter:changed"),
			).toEqual([
				{
					type: "counter:changed",
					itemId: spawned.itemId,
					itemUid: T.output,
					counterUid: T.energy,
					previous: {
						min: 0,
						max: 10,
						value: 5,
					},
					state: {
						min: 0,
						max: 10,
						value: 4,
					},
				},
			]);
			expect(split.commits[1]?.events).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						type: "item:removed",
						snapshot: expect.objectContaining({
							itemUid: T.output,
						}),
					}),
				]),
			);
			expect(
				grouped.commits
					.flatMap((commit) => commit.events)
					.filter((event) => event.type.startsWith("item:")),
			).toEqual([]);
			expect(
				grouped.commits
					.flatMap((commit) => commit.events)
					.filter((event) => event.type === "counter:changed"),
			).toEqual([]);
		}),
);
