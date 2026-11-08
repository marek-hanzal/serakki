import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const ownerItemId = "runtime:forge";
const lineUid = "line:selected";
const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		forge: {
			...timeConditions,
			...base.items.forge,
			trigger: "action",

			production: {
				lines: [
					{
						uid: lineUid,
						title: "Selected",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1_000,
						ui: "default",
						visible: "condition:fixture:actionLineVisibility:0:visible",
					},
				],
			},
			conditions: [
				...timeConditions.conditions,
				{
					uid: "condition:fixture:actionLineVisibility:0:visible",
					title: "Visibility gate",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: "ruleset:fixture:actionLineVisibility:0:visible",
						title: "Visibility gate",
						children: [
							{
								type: "range",
								min: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "water",
									},
								},
								not: false,
							},
						],
						not: true,
					},
				},
			],
		},
	},
});

describe("Action recipe visibility", () => {
	it("blocks a hidden Action without losing accepted work", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: ownerItemId,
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
				const visibleAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: yield* readRuntimeFx(),
				});
				const accepted = yield* startActionLineFx({
					ownerItemId,
				});
				const blocker = yield* spawnItemFx({
					id: "runtime:blocker",
					itemUid: "water",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				const before = yield* (yield* CommittedTransitionsFx).read;
				const hiddenAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: before.runtime,
				});
				const enqueue = yield* Effect.result(
					startActionLineFx({
						ownerItemId,
					}),
				);
				const after = yield* (yield* CommittedTransitionsFx).read;
				yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const removed = yield* forceRemoveRuntimeItemFx({
							item: blocker,
							origin: blocker.location,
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
					elapsedMs: 1000,
				});
				const restoredAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: yield* readRuntimeFx(),
				});
				const restarted = yield* startActionLineFx({
					ownerItemId,
				});
				return {
					accepted,
					after,
					before,
					enqueue,
					hiddenAction,
					restoredAction,
					visibleAction,
					restarted,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.visibleAction).toMatchObject({
			kind: "start-action-line",
			productionUid: lineUid,
			canStart: true,
		});
		expect(result.hiddenAction).toEqual({
			kind: "start-action-line",
			productionUid: lineUid,
			canStart: false,
		});
		for (const attempt of [
			result.enqueue,
		]) {
			expect(attempt._tag).toBe("Failure");
			if (attempt._tag === "Failure") {
				expect(attempt.failure).toMatchObject({
					_tag: "ActionLineUnavailableError",
					ownerItemId,
				});
			}
		}
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.jobs).toEqual([
			result.accepted,
		]);
		expect(result.restarted.productionUid).toBe(lineUid);
		expect(result.restoredAction).toMatchObject({
			kind: "start-action-line",
			productionUid: lineUid,
			canStart: true,
		});
	});
});
