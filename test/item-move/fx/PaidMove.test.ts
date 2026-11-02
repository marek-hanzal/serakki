import assert from "node:assert/strict";
import { expect, it } from "vitest";
import { Effect, Random } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { useGameFx } from "~test/support/useGameFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { removeRuntimeItemFx } from "~/game-runtime/fx/removeRuntimeItemFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

it("keeps paid work and its profile through blocked retries and hydration, then completes one step without charging again", async () => {
	// The blocked output must preserve only selection while the already paid Job remains intact.
	const config = createInteractionTestConfig({
		board: {
			width: 3,
			height: 1,
		},
		rule: {
			uid: "unused",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
			first: "dragged",
		},
	});
	delete config.items.source.interactions;
	config.items.source.moves = [
		"wander-a",
		"wander-b",
	].map((uid) => ({
		uid,
		title: uid,
		weight: 1,
		...constantLineConditions,
	}));
	config.items.source.lines = [
		LineSchema.parse({
			uid: "burn",
			title: "Paid step",
			...constantLineConditions,
			input: [
				{
					type: "materials",
					mode: "consume",
					quantity: {
						min: 1,
						max: 1,
					},
					query: {
						selector: {
							type: "item",
							itemUid: "output",
						},
						distance: "far",
					},
				},
			],
			outcome: [
				{
					weight: 1,
					...constantOutcomeConditions,
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "move",
									...constantOutcomeConditions,
								},
							],
						},
					],
				},
			],
		}),
	];
	config.items.source.production = {
		maxQueueSize: 1,
		lines: [
			ProductionSchema.parse({
				uid: "burn-use",
				lineUid: "burn",
				runtimeMs: 100,
				show: "condition:always",
				hide: "condition:never",
			}),
		],
	};
	config.spaces[0].board = [
		{
			itemUid: "source",
			x: 0,
			y: 0,
		},
		{
			itemUid: "blocker",
			x: 1,
			y: 0,
		},
		{
			itemUid: "output",
			x: 2,
			y: 0,
		},
	];
	const blocked = await Effect.runPromise(
		Effect.gen(function* () {
			yield* startFx();
			const original = yield* readRuntimeFx();
			const mover = original.items.find(({ item }) => item.uid === "source");
			assert.ok(mover);
			yield* enqueueLineFx({
				ownerItemId: mover.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "burn-use",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 3000,
			});
			const first = yield* readRuntimeFx();
			const firstMover = first.items.find(({ id }) => id === mover.id);
			assert.ok(firstMover?.selectedMoveUid);
			assert.equal(
				first.jobs.find(({ ownerItemId }) => ownerItemId === mover.id)?.remainingMs,
				0,
			);
			assert.equal(
				first.items.find(({ item }) => item.uid === "output")?.location.scope,
				"job",
			);
			assert.deepEqual(firstMover.location, mover.location);
			const transition = yield* (yield* CommittedTransitionsFx).read;
			assert.equal(transition.events.filter(({ type }) => type === "item:moved").length, 0);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 500,
			});
			const retried = yield* readRuntimeFx();
			assert.equal(
				retried.items.find(({ id }) => id === mover.id)?.selectedMoveUid,
				firstMover.selectedMoveUid,
			);
			assert.equal(
				retried.jobs.find(({ ownerItemId }) => ownerItemId === mover.id)?.remainingMs,
				0,
			);
			return {
				moverId: mover.id,
				selectedMoveUid: firstMover.selectedMoveUid,
				state: StateSchema.parse(
					fromRuntimeFn({
						runtime: retried,
					}),
				),
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Random.withSeed("paid-blocked-profile"),
		),
	);

	await Effect.runPromise(
		Effect.gen(function* () {
			const restored = yield* readRuntimeFx();
			assert.equal(
				restored.items.find(({ id }) => id === blocked.moverId)?.selectedMoveUid,
				blocked.selectedMoveUid,
			);
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const wall = runtime.items.find(({ item }) => item.uid === "blocker");
					assert.ok(wall);
					const removed = yield* removeRuntimeItemFx({
						item: wall,
						runtime,
					});
					return [
						undefined,
						removed.runtime,
						removed.events,
					] as const;
				}),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const completed = yield* readRuntimeFx();
			assert.equal(completed.jobs.length, 0);
			assert.equal(
				completed.items.some(({ item }) => item.uid === "output"),
				false,
			);
			assert.equal(
				completed.items.find(({ id }) => id === blocked.moverId)?.selectedMoveUid,
				blocked.selectedMoveUid,
			);
			expect(
				completed.items.find(({ id }) => id === blocked.moverId)?.location,
			).toMatchObject({
				scope: "board",
				position: {
					x: 1,
					y: 0,
				},
			});
		}).pipe(
			useGameFx({
				config,
				state: blocked.state,
			}),
		),
	);
});
