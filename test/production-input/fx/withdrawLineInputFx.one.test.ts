import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Exit } from "effect";
import { expect, it } from "vitest";

import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	lineUid,
	ownerItemId,
	prepareQueuedBufferedLineFx,
	queuedInputTestConfig,
} from "~test/production-input/fx/withdrawLineInputFx.queue.test/prepareQueuedBufferedLineFx";

it("returns exactly one piece per click, retaining other identities after clearing its queue", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* prepareQueuedBufferedLineFx();
			const before = yield* readRuntimeFx();
			for (let remaining = 2; remaining >= 0; remaining--) {
				const result = yield* withdrawLineInputFx({
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
					inputIndex: 0,
					amount: "one",
				});
				const after = yield* readRuntimeFx();
				expect(result.withdrawnItemCount).toBe(1);
				expect(after.jobQueue).toEqual(
					before.jobQueue.filter((request) => request.ownerItemId !== ownerItemId),
				);
				expect(after.items.filter((item) => item.location.scope === "input").length).toBe(
					remaining,
				);
				expect(
					after.items.filter(
						(item) => item.item.uid === "water" && item.location.scope === "board",
					).length,
				).toBe(3 - remaining);
			}
			const empty = yield* readRuntimeFx();
			expect(
				Exit.isFailure(
					yield* Effect.exit(
						withdrawLineInputFx({
							ownerItemId,
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: lineUid,
							}),
							inputIndex: 0,
							amount: "one",
						}),
					),
				),
			).toBe(true);
			expect(yield* readRuntimeFx()).toEqual(empty);
		}).pipe(
			useGameFx({
				config: queuedInputTestConfig,
			}),
		),
	);
});

it("returns a timed input with its exact identity and elapsed clock intact", () => {
	const config = GameConfigSchema.parse({
		...queuedInputTestConfig,
		items: {
			...queuedInputTestConfig.items,
			water: {
				...constantConditions,
				...queuedInputTestConfig.items.water,

				lifetime: {
					durationMs: 12000,
					lines: [],
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: ownerItemId,
				itemUid: "workshop",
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
			const buffered = yield* createRuntimeItemFx({
				id: "timed-water",
				item: config.items.water,
				location: {
					scope: "input",
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
					inputIndex: 0,
				},
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: [
							...runtime.items,
							buffered,
						].map((item) =>
							item.id === "timed-water"
								? {
										...item,
										schedule: {
											remainingDurationMs: 3200,
										},
									}
								: item,
						),
					},
					[],
				] as const),
			);
			yield* withdrawLineInputFx({
				ownerItemId,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: lineUid,
				}),
				inputIndex: 0,
				amount: "one",
			});
			const after = yield* readRuntimeFx();
			expect(after.items.find((item) => item.id === "timed-water")).toMatchObject({
				location: {
					scope: "board",
				},
				schedule: {
					remainingDurationMs: 3200,
				},
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
