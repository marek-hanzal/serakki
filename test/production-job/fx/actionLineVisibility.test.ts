import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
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

const lineUid = 201;
const visibleUid = 301;
const visibleRootUid = 302;
const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		[U.forge]: {
			...base.items[U.forge],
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
						visible: visibleUid,
					},
				],
			},
			conditions: [
				...timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}).conditions,
				{
					uid: visibleUid,
					title: "Visibility gate",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: visibleRootUid,
						title: "Visibility gate",
						children: [
							{
								type: "range",
								min: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.water,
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
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const visibleAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: yield* readRuntimeFx(),
				});
				const accepted = yield* startActionLineFx({
					ownerItemId: owner.id,
				});
				const blocker = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const before = yield* (yield* CommittedTransitionsFx).read;
				const hiddenAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: before.runtime,
				});
				const enqueue = yield* Effect.result(
					startActionLineFx({
						ownerItemId: owner.id,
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
					ownerItemId: owner.id,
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
			canStart: true,
		});
		expect(result.hiddenAction).toEqual({
			kind: "start-action-line",
			canStart: false,
		});
		expect(result.enqueue).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "ActionLineUnavailableError",
			},
		});
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.jobs).toEqual([
			result.accepted,
		]);
		expect(result.restarted.productionUid).toBe(lineUid);
		expect(result.restoredAction).toMatchObject({
			kind: "start-action-line",
			canStart: true,
		});
	});
});
