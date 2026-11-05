import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	boardFn,
	itemFn,
	prepareQueueFx,
	queueConfig,
	requestFn,
} from "./advanceRuntimeStepFx.queue.test/queueRuntime";

describe("replayRuntimeStepsFx", () => {
	it("omits a started job erased by a Space in a later step of the same commit", () => {
		const config = GameConfigSchema.parse({
			...queueConfig,
			spaces: [
				...queueConfig.spaces,
				{
					atmosphereUid: "atmosphere:default",
					uid: "empty",
					title: "Empty",
					width: 5,
					height: 2,
					board: [],
				},
			],
			items: {
				...queueConfig.items,
				forge: {
					...timeConditions,
					...queueConfig.items.forge,
					production: {
						...queueConfig.items.forge!.production!,
						lines: queueConfig.items.forge!.production!.lines.map((production) => ({
							...production,
							line:
								production.line.uid === "line:later"
									? {
											...production.line,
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
																		type: "space-reset",
																		spaceUid: "empty",
																	},
																],
															},
														],
													},
												],
											},
										}
									: production.line,
						})),
					},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const prepared = yield* prepareQueueFx(
					[
						requestFn("request:start", "line:later"),
					],
					[
						itemFn("owner:b", "forge", boardFn(1)),
					],
				);
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						{
							...prepared,
							items: prepared.items.map((item) => ({
								...item,
								item: config.items.forge!,
							})),
							jobs: [
								{
									id: "job:b",
									ownerItemId: "owner:b",
									executionUid: readItemLineUseUidFn({
										type: "production",
										uid: "line:later",
									}),
									durationMs: 1_000,
									remainingMs: 200,
								},
							],
						},
					] as const),
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return {
					runtime: yield* readRuntimeFx(),
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items).toEqual([]);
		expect(result.transition.simulationElapsedMs).toBe(200);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "job:completed",
				jobId: "job:b",
			}),
		);
		expect(result.transition.events.some((event) => event.type === "job:started")).toBe(false);
	});

	it("publishes Autofill only while its delivery remains outbound at replay publication", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* prepareQueueFx(
					[
						requestFn("request:older", "line:older"),
					],
					[
						itemFn("source:tool", "tool", boardFn(4)),
					],
				);
				const outbound = yield* replayRuntimeStepsFx({
					elapsedMs: 200,
					runtime,
				});
				const settled = yield* replayRuntimeStepsFx({
					elapsedMs: 600,
					runtime,
				});
				return {
					outboundEvents: projectCommittedEngineFactsFn({
						previousRuntime: runtime,
						runtime: outbound.runtime,
						facts: outbound.facts,
					}),
					settledEvents: projectCommittedEngineFactsFn({
						previousRuntime: runtime,
						runtime: settled.runtime,
						facts: settled.facts,
					}),
				};
			}).pipe(
				useGameFx({
					config: queueConfig,
				}),
			),
		);
		expect(result.outboundEvents).toContainEqual(
			expect.objectContaining({
				type: "line-input:autofill-started",
				scheduledQuantity: 1,
			}),
		);
		expect(
			result.settledEvents.some((event) => event.type === "line-input:autofill-started"),
		).toBe(false);
	});
});
