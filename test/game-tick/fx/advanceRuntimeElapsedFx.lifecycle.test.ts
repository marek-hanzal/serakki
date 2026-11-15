import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import {
	TickFailureTestUids as T,
	createTickFailureTestConfig,
} from "~test/game-tick/support/createTickFailureTestConfig";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("publishes a temporary item's lifecycle only across boundaries exposing its identity", () => {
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
	const run = (steps: readonly number[]) => {
		return Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				expect((yield* readRuntimeFx()).jobs).toEqual([
					expect.objectContaining({
						ownerItemId: owner.id,
						remainingMs: 100,
					}),
				]);
				const transitions = yield* CommittedTransitionsFx;
				let sequence = (yield* transitions.read).sequence;
				const commits: CommittedTransitionSchema.Type[] = [];
				for (const elapsedMs of steps) {
					yield* advanceRuntimeElapsedFx({
						elapsedMs,
					});
					const transition = yield* transitions.read;
					expect(transition.sequence).toBe(sequence + 1);
					sequence = transition.sequence;
					commits.push(transition);
				}
				return {
					owner,
					state: fromRuntimeFn({
						runtime: yield* readRuntimeFx(),
					}),
					commits,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	};
	const split = run([
		100,
		100,
	]);
	const grouped = run([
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
					item: expect.objectContaining({
						uid: T.completionOutput,
					}),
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
