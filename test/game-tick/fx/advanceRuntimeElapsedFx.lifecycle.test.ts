import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("publishes a temporary item's lifecycle only across boundaries exposing its identity", () => {
	const base = createTickFailureTestConfig();
	const production = base.items.forge.production;
	if (production === undefined) throw new Error("Expected producer fixture.");
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...constantConditions,
				...base.items.forge,
				production: {
					...production,
					lines: production.lines.map((line) => ({
						...line,
						runtimeMs: 100,
					})),
				},
			},
			completionOutput: {
				...constantConditions,
				...base.items.completionOutput,
				lifetime: {
					durationMs: 100,
					lines: [
						{
							lineUid: "line:expire",
							weight: 1,
						},
					],
				},
				lines: [
					{
						uid: "line:expire",
						title: "Expire",
						...constantLineConditions,
						input: [],
						outcome: [
							{
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "remove",
												...constantOutcomeConditions,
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
		let identity = 0;
		return Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				yield* startLineFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
				});
				expect((yield* readRuntimeFx()).jobs).toEqual([
					expect.objectContaining({
						ownerItemId: "owner",
						remainingMs: 100,
					}),
				]);
				const transitions = yield* CommittedTransitionsFx;
				let sequence = (yield* transitions.read).sequence;
				const commits: CommittedTransitionSchema.Type[] = [];
				for (const elapsedMs of steps) {
					yield* runTickRuntimeByFx({
						elapsedMs,
					});
					const transition = yield* transitions.read;
					expect(transition.sequence).toBe(sequence + 1);
					sequence = transition.sequence;
					commits.push(transition);
				}
				return {
					state: fromRuntimeFn({
						runtime: yield* readRuntimeFx(),
					}),
					commits,
				};
			}).pipe(
				useGameFx({
					config,
				}),
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `lifecycle:${identity++}`),
				),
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
			id: "owner",
			itemUid: "forge",
		},
	]);
	expect(split.state.jobs).toEqual([]);
	expect(split.commits).toHaveLength(2);
	expect(grouped.commits).toHaveLength(1);
	expect(split.commits[0]?.events).toContainEqual(
		expect.objectContaining({
			type: "item:spawned",
			itemUid: "completionOutput",
		}),
	);
	expect(split.commits[1]?.events).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				type: "item:expired",
				itemUid: "completionOutput",
			}),
			expect.objectContaining({
				type: "item:removed",
				snapshot: expect.objectContaining({
					item: expect.objectContaining({
						uid: "completionOutput",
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
});
