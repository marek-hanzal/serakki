import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { attemptQueuedLineStartFx } from "~/line-execution/fx/attemptQueuedLineStartFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { enqueueLineRuntimeFx } from "~/line-execution/fx/enqueueLineRuntimeFx";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { projectRandomCompletionItems } from "~test/line-execution/support/randomCompletionTestRuntime";
import {
	createBlockedQueueFixture,
	type Blocker,
} from "./attemptQueuedLineStartFx.blocked.test/fixture";

describe("queued blocked probes", () => {
	it("settles one ready timer atomically and retains its pending identity, inputs and Units on blocked output", () => {
		const base = createJobTestConfig();
		const line = base.items.forge.lines[0];
		const material = line?.input[0];
		if (line === undefined || material?.type !== "materials")
			throw new Error("Expected material fixture.");
		const executionUid = readLineExecutionUidFn({
			type: "interval",
			uid: line.uid,
		});
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				outputA: {
					...base.items.tool,
					uid: "outputA",
				},
				outputB: {
					...base.items.tool,
					uid: "outputB",
				},
				forge: {
					...base.items.forge,
					production: undefined,
					units: {
						amount: 2,
						lines: [],
					},
					interval: {
						intervalMs: 100,
						lines: [
							line.uid,
						],
					},
					lines: [
						{
							...line,
							input: [
								{
									...material,
									quantity: {
										min: 1,
										max: 1,
									},
								},
								{
									type: "units",
									units: {
										cost: 1,
										from: "self",
									},
									query: {
										distance: "self",
										selector: {
											type: "item",
											itemUid: "forge",
										},
									},
								},
							],
							outcome: [
								...(
									[
										"outputA",
										"outputB",
									] as const
								).map((itemUid) => ({
									weight: 1,
									...constantOutcomeConditions,
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "item",
													itemUid,
													quantity: {
														min: 3,
														max: 3,
													},
													placement: "random",
													...constantOutcomeConditions,
												},
											],
										},
									],
								})),
							],
						},
					],
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const board = (x: number, y: number) => ({
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x,
						y,
					},
				});
				const owner = yield* spawnItemFx({
					id: "timer:owner",
					itemUid: "forge",
					location: board(0, 0),
				});
				const input = yield* spawnItemFx({
					id: "timer:input",
					itemUid: "water",
					location: board(1, 0),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: owner.id,
					executionUid,
					inputIndex: 0,
					sourceItemId: input.id,
					sourceItemRevision: input.revision,
				});
				for (let y = 0; y < 2; y++)
					for (let x = 0; x < 5; x++)
						if (x !== 0 || y !== 0)
							yield* spawnItemFx({
								id: `timer:blocker:${x}:${y}`,
								itemUid: "tool",
								location: board(x, y),
							});
				const queued = yield* enqueueLineRuntimeFx({
					ownerItemId: owner.id,
					executionUid,
					trigger: "clock-interval",
					runtime: yield* readRuntimeFx(),
				});
				const blocked = yield* attemptQueuedLineStartFx({
					requestId: queued.request.id,
					runtime: queued.runtime,
				});
				const free = {
					...queued.runtime,
					items: queued.runtime.items.filter(
						(item) => !item.id.startsWith("timer:blocker:"),
					),
				};
				const immediate = yield* attemptQueuedLineStartFx({
					requestId: queued.request.id,
					runtime: free,
				}).pipe(
					Effect.provideServiceEffect(
						Random.Random,
						makeFixedRandomFx([
							0.01,
						]),
					),
				);
				const retried = yield* attemptQueuedLineStartFx({
					requestId: queued.request.id,
					runtime: free,
				}).pipe(
					Effect.provideServiceEffect(
						Random.Random,
						makeFixedRandomFx([
							0.99,
						]),
					),
				);
				return {
					queued,
					blocked,
					immediate,
					retried,
					owner,
					input,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.blocked.type).toBe("blocked");
		expect(result.blocked.runtime).toBe(result.queued.runtime);
		expect(result.blocked.runtime.jobs).toEqual([]);
		const blockedOwner = result.blocked.runtime.items.find(
			(item) => item.id === result.owner.id,
		);
		if (blockedOwner === undefined) throw new Error("Expected pending owner.");
		expect(readItemRemainingUnitsFn(blockedOwner)).toBe(2);
		expect(
			result.blocked.runtime.items.find((item) => item.id === result.input.id)?.location
				.scope,
		).toBe("input");
		expect(result.immediate.type).toBe("started");
		expect(result.immediate.runtime.jobs).toEqual([]);
		expect(result.immediate.runtime.jobQueue).toEqual([]);
		expect(
			result.immediate.runtime.items.find((item) => item.id === result.owner.id)
				?.remainingUnits,
		).toBe(1);
		expect(result.immediate.runtime.items.some((item) => item.id === result.input.id)).toBe(
			false,
		);
		expect(projectRandomCompletionItems(result.immediate.runtime)).not.toEqual([]);
		expect(projectRandomCompletionItems(result.retried.runtime)).toEqual(
			projectRandomCompletionItems(result.immediate.runtime),
		);
	});
	it.each<Blocker>([
		"missing-input",
		"rule",
		"self-unit",
		"aggregate-self-unit",
		"target-unit",
	])(
		"preserves input, units, reservations, deliveries and randomness on %s rejection",
		(blocker) => {
			const { config, runtime, request } = createBlockedQueueFixture(blocker);
			const snapshot = structuredClone(runtime);
			const expectedRandom = Effect.runSync(
				Random.next.pipe(Random.withSeed("queue-probes")),
			);
			const result = Effect.runSync(
				Effect.gen(function* () {
					const first = yield* attemptQueuedLineStartFx({
						requestId: request.id,
						runtime,
					});
					const retry = yield* attemptQueuedLineStartFx({
						requestId: request.id,
						runtime: first.runtime,
					});
					const random = yield* Random.next;
					const later = yield* attemptQueuedLineStartFx({
						requestId: "request:ready",
						runtime: retry.runtime,
					});
					return {
						first,
						retry,
						random,
						later,
					};
				}).pipe(
					Random.withSeed("queue-probes"),
					useGameFx({
						config,
					}),
				),
			);

			for (const attempt of [
				result.first,
				result.retry,
			]) {
				expect(attempt).toMatchObject({
					type: "blocked",
					error: {
						_tag: "LineRunUnavailableError",
					},
				});
				expect(attempt.runtime).toBe(runtime);
				expect(attempt).not.toHaveProperty("facts");
			}
			expect(runtime).toEqual(snapshot);
			expect(result.random).toBe(expectedRandom);
			expect(result.later.type).toBe("started");
			expect(result.later.runtime.jobQueue).toEqual([
				request,
			]);
			expect(result.later.runtime.items.find((item) => item.id === "buffer")).toEqual(
				snapshot.items.find((item) => item.id === "buffer"),
			);
		},
	);

	it("does not let mixed missing and buffered input costs claim Autofill priority beyond the shared unit budget", () => {
		const { config, runtime, request } = createBlockedQueueFixture("aggregate-self-unit");
		const result = Effect.runSync(
			advanceRuntimeStepFx(runtime).pipe(
				useGameFx({
					config,
				}),
			),
		);
		const events = projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: result.runtime,
			facts: result.facts,
		});
		expect(result.runtime.jobs).toMatchObject([
			{
				ownerItemId: request.ownerItemId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "ready",
				}),
			},
		]);
		expect(result.runtime.jobQueue).toEqual([
			request,
		]);
		expect(result.runtime.items).toEqual(runtime.items);
		expect(events).toMatchObject([
			{
				type: "job:started",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "ready",
				}),
			},
		]);
	});
});
