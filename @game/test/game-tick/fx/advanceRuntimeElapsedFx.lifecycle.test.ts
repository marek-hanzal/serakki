import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	TickFailureTestUids as T,
	createTickFailureTestConfig,
} from "~test/game-tick/support/createTickFailureTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { z } from "zod";

it("publishes a temporary item's lifecycle only across boundaries exposing its identity", async () => {
	const base = createTickFailureTestConfig();
	const production = base.items[U.forge].production;
	if (production === undefined) throw new Error("Expected producer fixture.");
	const config = GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: 201,
				title: "Energy",
			},
		],
		items: {
			...base.items,
			[U.forge]: {
				...base.items[U.forge],
				production: {
					...production,
					lines: production.lines.map((line) => ({
						...line,
						runtimeMs: 100,
					})),
				},
			},
			[T.completionOutput]: {
				...base.items[T.completionOutput],
				counters: [
					{
						uid: 201,
						initial: 5,
						min: 0,
						max: 10,
					},
				],
				interval: [
					{
						uid: 211,
						intervalMs: 100,
						type: "roll-set",
						sets: [
							{
								type: "roll",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "counter",
												counterUid: 201,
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
					},
				],
			},
		},
	});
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
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const engine = yield* createEngineFixtureFx({
						config: prepareGameConfigFn(config),
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const owner = engine.readCheckpointFn().state.items[0];
					if (owner === undefined)
						throw new Error("Transient lifetime fixture lost its owner.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: U.line,
							},
						}).outcome.kind,
					).toBe("ok");
					expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(100);
					let sequence = engine.readCheckpointFn().sequence;
					const commits = [];
					for (const elapsedMs of steps) {
						const reply = engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: elapsedMs / 100,
							},
						});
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
				}),
			),
		);
	const split = await run([
		100,
		100,
	]);
	const grouped = await run([
		200,
	]);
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
				itemUid: T.completionOutput,
			},
			event,
		),
	);
	if (spawned === undefined) throw new Error("Expected the split commit to expose the Item.");
	expect(split.commits[1]?.events.filter((event) => event.type === "counter:changed")).toEqual([
		{
			type: "counter:changed",
			itemId: spawned.itemId,
			itemUid: T.completionOutput,
			counterUid: 201,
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
					itemUid: T.completionOutput,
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
});
