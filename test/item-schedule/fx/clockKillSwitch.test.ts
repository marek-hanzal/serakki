import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { settleTerminalItemRuntimeFx } from "~/item-terminal/fx/settleTerminalItemRuntimeFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createLine,
	createExpiryLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

const configFn = (mode: "kill-switch" | "loose-kill", runtimeMs = 100) => {
	const config = createClockConfig({terminationMode: mode,lines:[{...createLine({uid: "a",outcome: createOutput([
						{
							itemUid: "result",
						},
					])})},createExpiryLine(
				createOutput([
					{
						itemUid: "expired",
					},
					{
						itemUid: "expired",
					},
					{
						itemUid: "expired",
					},
				]),
			)],production:{maxQueueSize:1,lines:[{uid:"a",lineUid:"a",runtimeMs:0,default:false,ui:"default",show:"condition:always",hide:"condition:never"}]},interval:{intervalMs: 100,lines:["a"]},lifetime:{durationMs: 100,lines:["line:expiry"]}});
	return {
		...config,
		items: {
			...config.items,
			result: {
				...config.items.result!,
			},
		},
	};
};

const fillBoardFx = Effect.fn("fillKillTestBoardFx")(function* () {
	for (let n = 1; n < 12; n++)
		yield* spawnItemFx({
			id: `blocker:${n}`,
			itemUid: "permit",

			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "initial",
				}),
				position: {
					x: n % 6,
					y: Math.floor(n / 6),
				},
			},
		});
});

const advanceWithEventsFx = Effect.fn("advanceKillTestStepFx")(function* (
	previousRuntime: RuntimeSchema.Type,
) {
	const step = yield* advanceRuntimeStepFx(previousRuntime);
	return {
		runtime: step.runtime,
		events: projectCommittedEngineFactsFn({
			previousRuntime,
			runtime: step.runtime,
			facts: step.facts,
		}),
	};
});

describe("Clock kill switch", () => {
	it.each([
		"kill-switch",
		"loose-kill",
	] as const)("settles a timed expiry job on a full Board according to %s", (mode) => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				yield* fillBoardFx();
				const started = yield* tickClockFx(100);
				const working = yield* tickClockFx(200);
				const completed = yield* tickClockFx(100);
				return {
					started,
					working,
					completed,
				};
			}).pipe(
				useGameFx({
					config: createClockConfig({terminationMode: mode,lines:[{...createExpiryLine(
									createOutput([
										{
											itemUid: "expired",
										},
										{
											itemUid: "expired",
										},
										{
											itemUid: "expired",
										},
									]),
								)}],interval:{intervalMs: undefined,lines:[]},lifetime:{durationMs: 100,lines:["line:expiry"]}}),
				}),
			),
		);
		expect(result.started.jobs).toMatchObject([
			{
				remainingMs: 300,
			},
		]);
		expect(result.working.jobs).toMatchObject([
			{
				remainingMs: 100,
			},
		]);
		expect(result.working.items.some((item) => item.item.uid === "clock")).toBe(true);
		if (mode === "kill-switch") {
			expect(result.completed.jobs).toEqual([]);
			expect(result.completed.items.some((item) => item.item.uid === "clock")).toBe(false);
			expect(
				result.completed.items.filter((item) => item.item.uid === "expired"),
			).toHaveLength(1);
		} else {
			expect(result.completed.jobs).toMatchObject([
				{
					remainingMs: 0,
				},
			]);
			expect(result.completed.items.some((item) => item.item.uid === "clock")).toBe(true);
			expect(
				result.completed.items.filter((item) => item.item.uid === "expired"),
			).toHaveLength(0);
		}
	});
	it.each([
		"kill-switch",
		"loose-kill",
	] as const)("settles a full-board blocked job according to %s", (mode) => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				yield* startLineFx({
					ownerItemId: "runtime:clock",
					executionUid:readLineExecutionUidFn({type:"interval",uid:"a"}),
				});
				yield* fillBoardFx();
				const before = yield* readRuntimeFx();
				const step = yield* advanceWithEventsFx(before);
				const completed =
					mode === "kill-switch" ? yield* advanceWithEventsFx(step.runtime) : undefined;
				return {
					before,
					step,
					completed,
				};
			}).pipe(
				useGameFx({
					config: configFn(mode),
				}),
			),
		);
		if (mode === "loose-kill") {
			expect(result.step.runtime.jobs).toHaveLength(1);
			expect(result.step.runtime.items.some((item) => item.id === "runtime:clock")).toBe(
				true,
			);
			expect(result.step.events).toEqual([
				expect.objectContaining({
					type: "job:queued",
					ownerItemId: "runtime:clock",
					executionUid:readLineExecutionUidFn({type:"interval",uid:"a"}),
				}),
				expect.objectContaining({
					type: "job:queued",
					ownerItemId: "runtime:clock",
					executionUid:readLineExecutionUidFn({type:"lifetime",uid:"line:expiry"}),
				}),
			]);
		} else {
			expect(result.step.runtime.jobs).toMatchObject([
				{
					lineUid: "line:expiry",
				},
			]);
			expect(result.step.runtime.jobQueue).toEqual([]);
			expect(result.step.runtime.items.some((item) => item.id === "runtime:clock")).toBe(
				true,
			);
			expect(result.completed?.runtime.jobs).toEqual([]);
			expect(
				result.completed?.runtime.items.some((item) => item.id === "runtime:clock"),
			).toBe(false);
			expect(
				result.completed?.runtime.items.filter((item) => item.item.uid === "expired"),
			).toHaveLength(1);
			expect(result.completed?.runtime.items.some((item) => item.item.uid === "result")).toBe(
				false,
			);
			expect(result.step.events).toContainEqual(
				expect.objectContaining({
					type: "job:aborted",
					reason: "owner-removed",
				}),
			);
			const losses = result.completed?.events.filter(
				(event) => event.type === "item:discarded",
			);
			expect(losses).toHaveLength(2);
			expect(losses).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						source: "expiry-outcome",
						quantity: 1,
						reason: "board:full",
					}),
				]),
			);
		}
		// Planning never publishes or mutates the supplied snapshot.
		expect(result.before.jobs[0]?.remainingMs).toBe(100);
		expect(result.before.items.some((item) => item.id === "runtime:clock")).toBe(true);
	});

	it("lets a completion at the expiry boundary win but starts no final Clock pulse or queued successor", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				yield* startLineFx({
					ownerItemId: "runtime:clock",
					executionUid:readLineExecutionUidFn({type:"interval",uid:"a"}),
				});
				const before = yield* readRuntimeFx();
				const previousRuntime = {
					...before,
					jobQueue: [
						{
							id: "queued",
							ownerItemId: "runtime:clock",
							executionUid:readLineExecutionUidFn({type:"interval",uid:"a"}),
						},
					],
				};
				const boundary = yield* advanceWithEventsFx(previousRuntime);
				const completed = yield* advanceWithEventsFx(boundary.runtime);
				return {
					boundary,
					completed,
				};
			}).pipe(
				useGameFx({
					config: configFn("kill-switch"),
				}),
			),
		);
		expect(result.boundary.runtime.jobs).toMatchObject([
			{
				lineUid: "line:expiry",
			},
		]);
		expect(result.boundary.runtime.jobQueue).toEqual([]);
		expect(
			result.boundary.runtime.items.filter((item) => item.item.uid === "result"),
		).toHaveLength(1);
		expect(
			result.boundary.events.filter((event) => event.type === "job:completed"),
		).toHaveLength(1);
		expect(result.boundary.events.some((event) => event.type === "job:aborted")).toBe(false);
		expect(result.completed.runtime.items.some((item) => item.id === "runtime:clock")).toBe(
			false,
		);
	});

	it("cancels unfinished work at expiry rather than waiting for its duration", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				yield* startLineFx({
					ownerItemId: "runtime:clock",
					executionUid:readLineExecutionUidFn({type:"interval",uid:"a"}),
				});
				const boundary = yield* advanceWithEventsFx(yield* readRuntimeFx());
				const completed = yield* advanceWithEventsFx(boundary.runtime);
				return {
					boundary,
					completed,
				};
			}).pipe(
				useGameFx({
					config: configFn("kill-switch", 1000),
				}),
			),
		);
		expect(result.boundary.runtime.jobs).toMatchObject([
			{
				lineUid: "line:expiry",
			},
		]);
		expect(result.boundary.runtime.items.some((item) => item.item.uid === "result")).toBe(
			false,
		);
		expect(result.boundary.events.filter((event) => event.type === "job:aborted")).toHaveLength(
			1,
		);
		expect(result.completed.runtime.jobs).toEqual([]);
	});

	it("rolls back removal and cancelled work when expiry outcome fails for a non-capacity reason", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnClockItemFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					executionUid:readLineExecutionUidFn({type:"interval",uid:"a"}),
				});
				const before = yield* readRuntimeFx();
				const attempt = yield* Effect.result(
					modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							const removed = yield* settleTerminalItemRuntimeFx({
								cause: "expired",
								item: owner,
								origin: {
									scope: "board",
									space: readSpaceInstanceIdFn({
										spaceUid: "initial",
									}),
									position: {
										x: 0,
										y: 0,
									},
								},
								removalMode: "kill-switch",
								outcome: createOutput([
									{
										itemUid: "missing-outcome",
									},
								]),
								randomSeed: "rollback",
								runtime,
							});
							return [
								undefined,
								removed.runtime,
								removed.facts,
							] as const;
						}),
					),
				);
				return {
					attempt,
					before,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn("kill-switch"),
				}),
			),
		);
		expect(Result.isFailure(result.attempt)).toBe(true);
		expect(result.after).toEqual(result.before);
	});
});
