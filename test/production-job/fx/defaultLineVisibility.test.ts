import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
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
import { removeRuntimeItemFx } from "~/game-runtime/fx/removeRuntimeItemFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { fillDefaultLineQueueFx } from "~/production-job/fx/fillDefaultLineQueueFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";

const ownerItemId = "runtime:forge";
const lineUid = "line:selected";
const base = createJobTestConfig(4);
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		forge: {
			...constantConditions,
			...base.items.forge,
			trigger: "default-production",
			lines: [
				{
					...constantLineConditions,
					uid: "line:fallback",
					title: "Fallback",
					input: [],
				},
				{
					...constantLineConditions,
					uid: lineUid,
					title: "Selected",
					input: [],
				},
			],
			production: {
				maxQueueSize: 4,
				lines: [
					{
						uid: "line:fallback",
						lineUid: "line:fallback",
						runtimeMs: 1_000,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: lineUid,
						lineUid: lineUid,
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:fixture:defaultLineVisibility:0:hide",
					},
				],
			},
			ruleSets: [
				...constantConditions.ruleSets,
				{
					uid: "ruleset:fixture:defaultLineVisibility:0:hide",
					title: "hide gate",
					rules: [
						{
							type: "exists",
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
				},
			],
			conditions: [
				...constantConditions.conditions,
				{
					uid: "condition:fixture:defaultLineVisibility:0:hide",
					title: "hide gate",
					ruleSets: [
						{
							ruleSetUid: "ruleset:fixture:defaultLineVisibility:0:hide",
							not: false,
						},
					],
				},
			],
		},
	},
});

describe("Default line visibility", () => {
	it("blocks a hidden selected Default without losing selection or accepted work", () => {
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
				yield* setLineSelectionFx({
					selection: "default",
					productionUid: lineUid,
					ownerItemId,
				});
				const visibleAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: yield* readRuntimeFx(),
				});
				const accepted = yield* enqueueDefaultLineFx({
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
					enqueueDefaultLineFx({
						ownerItemId,
					}),
				);
				const fill = yield* Effect.result(
					fillDefaultLineQueueFx({
						ownerItemId,
					}),
				);
				const after = yield* (yield* CommittedTransitionsFx).read;
				const exact = yield* enqueueLineFx({
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
				});
				yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const removed = yield* removeRuntimeItemFx({
							item: blocker,
							runtime,
						});
						return [
							undefined,
							removed.runtime,
							removed.events,
						] as const;
					}),
				);
				const restoredAction = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: yield* readRuntimeFx(),
				});
				const restoredFill = yield* fillDefaultLineQueueFx({
					ownerItemId,
				});
				return {
					accepted,
					after,
					before,
					enqueue,
					exact,
					fill,
					hiddenAction,
					restoredAction,
					restoredFill,
					visibleAction,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.visibleAction).toMatchObject({
			kind: "enqueue-default-line",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: lineUid,
			}),
			canEnqueue: true,
		});
		expect(result.hiddenAction).toEqual({
			kind: "enqueue-default-line",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: lineUid,
			}),
			canEnqueue: false,
			queue: {
				available: true,
				capacity: 4,
				used: 1,
			},
		});
		for (const attempt of [
			result.enqueue,
			result.fill,
		]) {
			expect(attempt._tag).toBe("Failure");
			if (attempt._tag === "Failure") {
				expect(attempt.failure).toMatchObject({
					_tag: "DefaultLineQueueUnavailableError",
					ownerItemId,
				});
			}
		}
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.defaultProductionByOwnerItemId[ownerItemId]).toBe(lineUid);
		expect(result.after.runtime.jobQueue).toEqual([
			result.accepted,
		]);
		expect(result.exact.executionUid).toBe(
			readItemLineUseUidFn({
				type: "production",
				uid: lineUid,
			}),
		);
		expect(result.restoredAction).toMatchObject({
			kind: "enqueue-default-line",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: lineUid,
			}),
			canEnqueue: true,
		});
		expect(result.restoredFill.added).toHaveLength(2);
		expect(result.restoredFill.executionUid).toBe(
			readItemLineUseUidFn({
				type: "production",
				uid: lineUid,
			}),
		);
	});
});
