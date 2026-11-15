import assert from "node:assert/strict";
import { expect, it } from "vitest";
import { Effect } from "effect";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";

import { useGameFx } from "~test/support/useGameFx";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

it("keeps paid work through blocked retries and hydration, then completes one step without charging again", async () => {
	// The blocked output must preserve paid work while the already paid Job remains intact.
	const config = createInteractionTestConfig({
		board: {
			width: 3,
			height: 1,
		},
		rule: {
			uid: 601,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
		},
	});
	delete config.items[U.source].interactions;

	config.items[U.source].production = {
		lines: [
			ProductionLineSchema.parse({
				...ProductionLineSchema.parse({
					runtimeMs: 0,
					uid: 602,
					title: "Paid step",
					input: [
						{
							type: "materials",
							quantity: 1,
							query: {
								selector: {
									type: "item",
									itemUid: U.output,
								},
								distance: "far",
							},
						},
					],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "move",
											},
										],
									},
								],
							},
						],
					},
				}),
				uid: 603,
				runtimeMs: 100,
			}),
		],
	};
	config.spaces[0].board = [
		{
			itemUid: U.source,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.blocker,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.output,
			x: 2,
			y: 0,
		},
	];
	const blocked = await Effect.runPromise(
		Effect.gen(function* () {
			yield* startFx();
			const original = yield* readRuntimeFx();
			const mover = original.items.find(({ item }) => item.uid === U.source);
			assert.ok(mover);
			yield* startLineFx({
				ownerItemId: mover.id,
				productionUid: 603,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 3000,
			});
			const first = yield* readRuntimeFx();
			const firstMover = first.items.find(({ id }) => id === mover.id);
			assert.ok(firstMover);
			assert.equal(
				first.jobs.find(({ ownerItemId }) => ownerItemId === mover.id)?.remainingMs,
				0,
			);
			assert.equal(
				first.items.find(({ item }) => item.uid === U.output),
				undefined,
			);
			assert.deepEqual(firstMover.location, mover.location);
			const transition = yield* (yield* CommittedTransitionsFx).read;
			assert.equal(transition.events.filter(({ type }) => type === "item:moved").length, 0);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 500,
			});
			const retried = yield* readRuntimeFx();

			assert.equal(
				retried.jobs.find(({ ownerItemId }) => ownerItemId === mover.id)?.remainingMs,
				0,
			);
			return {
				moverId: mover.id,
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	await Effect.runPromise(
		Effect.gen(function* () {
			const restored = yield* readRuntimeFx();
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(blocked.checkpoint);
			expect(
				fromRuntimeFn({
					runtime: restored,
				}),
			).toEqual(blocked.checkpoint.state);

			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const wall = runtime.items.find(({ item }) => item.uid === U.blocker);
					assert.ok(wall);
					const removed = yield* forceRemoveRuntimeItemFx({
						item: wall,
						origin: wall.location,
						runtime,
					});
					return [
						undefined,
						removed.runtime,
						removed.facts,
					] as const;
				}),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const completed = yield* readRuntimeFx();
			assert.equal(completed.jobs.length, 0);
			assert.equal(
				completed.items.some(({ item }) => item.uid === U.output),
				false,
			);

			expect(
				completed.items.find(({ id }) => id === blocked.moverId)?.location,
			).toMatchObject({
				position: {
					x: 1,
					y: 0,
				},
			});
		}).pipe(
			useGameFx({
				config,
				checkpoint: blocked.checkpoint,
			}),
		),
	);
});
