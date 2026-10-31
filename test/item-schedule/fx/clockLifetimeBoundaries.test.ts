import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";
import { createTemporaryMaterialLifecycleTestConfig } from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const board = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "initial",
	}),
	position: {
		x,
		y: 0,
	},
});

describe("Clock lifetime boundaries", () => {
	it("admits a tied pulse after the completing job frees the only queue slot", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const first = yield* tickClockFx(100);
				const second = yield* tickClockFx(100);
				return {
					first,
					second,
				};
			}).pipe(
				useGameFx({
					config: createClockConfig({lines:[{...createLine({uid: "pulse"})}],interval:{intervalMs: 100,lines:["pulse"]}}),
				}),
			),
		);
		expect(result.first.jobs).toHaveLength(1);
		expect(result.second.jobs).toHaveLength(1);
		expect(result.second.jobs[0].id).not.toBe(result.first.jobs[0].id);
		expect(result.second.jobs[0].remainingMs).toBe(100);
	});

	it("ages phase and lifetime outside Board and across a scope transition", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				temporary: {
					...base.items.temporary,
					lifetime: {durationMs: 600,lines:[]},
					interval: {intervalMs: 100,lines:[]},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "owner",

					location: board(0),
				});
				const material = yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "owner",
					executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
					inputIndex: 0,
					sourceItemId: material.id,
					sourceItemRevision: material.revision,
				});
				const stored = yield* readRuntimeFx();
				const aging = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: stored,
				});
				const returned = {
					...stored,
					items: stored.items.map((item) =>
						item.id === material.id
							? {
									...item,
									location: board(1),
								}
							: item,
					),
				};
				const returnStep = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: returned,
				});
				return {
					aging,
					returnStep,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		for (const resultStep of [
			result.aging,
			result.returnStep,
		]) {
			expect(
				resultStep.runtime.items.find((item) => item.id === "material")?.schedule,
			).toEqual({
				remainingIntervalMs: 100,
				pulseSequence: 1,
				remainingDurationMs: 500,
			});
			expect(resultStep.dispatched).toBe(true);
		}
	});
	it("expires a buffered Clock owner and returns its buffered roots from the outer owner", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				temporary: {...base.items.temporary,lines:[createLine({uid: "buffer",input: [
								{
									type: "materials",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "residue",
										},
									},
									quantity: {
										min: 1,
										max: 1,
									},
									mode: "consume",
								},
							]})],production:{maxQueueSize:1,lines:[{uid:"buffer",lineUid:"buffer",runtimeMs:0,default:false,ui:"default",show:"condition:always",hide:"condition:never"}]},lifetime:{durationMs: 100,lines:[]}},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "owner",

					location: board(0),
				});
				const material = yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				const child = yield* spawnItemFx({
					id: "child",
					itemUid: "residue",

					location: board(2),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: material.id,
					executionUid:readLineExecutionUidFn({type:"production",uid:"buffer"}),
					inputIndex: 0,
					sourceItemId: child.id,
					sourceItemRevision: child.revision,
				});
				const current = (yield* readRuntimeFx()).items.find(
					(item) => item.id === material.id,
				);
				if (current === undefined) throw new Error("Missing material owner.");
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "owner",
					executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
					inputIndex: 0,
					sourceItemId: current.id,
					sourceItemRevision: current.revision,
				});
				return yield* tickClockFx(100);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.items.some((item) => item.id === "material")).toBe(false);
		expect(result.items.find((item) => item.item.uid === "residue")).toMatchObject({
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "initial",
				}),
			},
		});
	});

	it("expires a buffered Clock before the next queued request can use it", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const owner = base.items.owner;
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				owner: {...owner,lines:[{...createLine({uid: "first"})},{...owner.lines[0],input: owner.lines[0].input.map((input) => ({
								...input,
								units: {
									from: "self",
									cost: 1,
								},
							}))}],production:{maxQueueSize:2,lines:[{uid:"first",lineUid:"first",runtimeMs:100,default:false,ui:"default",show:"condition:always",hide:"condition:never"},{uid:({...owner.lines[0],input: owner.lines[0].input.map((input) => ({
								...input,
								units: {
									from: "self",
									cost: 1,
								},
							}))}).uid,lineUid:({...owner.lines[0],input: owner.lines[0].input.map((input) => ({
								...input,
								units: {
									from: "self",
									cost: 1,
								},
							}))}).uid,runtimeMs:0,default:false,ui:"default",show:"condition:always",hide:"condition:never"}]},units:{amount: 5,lines:[]}},
				temporary: {
					...base.items.temporary,
					lifetime: {durationMs: 100,lines:[]},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "owner",

					location: board(0),
				});
				const material = yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "owner",
					executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
					inputIndex: 0,
					sourceItemId: material.id,
					sourceItemRevision: material.revision,
				});
				yield* startLineFx({
					ownerItemId: "owner",
					executionUid:readLineExecutionUidFn({type:"production",uid:"first"}),
				});
				yield* enqueueLineFx({
					ownerItemId: "owner",
					executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
				});
				return yield* tickClockFx(100);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.items.find((item) => item.id === "owner")?.remainingUnits).toBeUndefined();
		expect(result.items.some((item) => item.id === "material")).toBe(false);
		expect(result.jobs).toEqual([]);
		expect(result.jobQueue).toMatchObject([
			{
				ownerItemId: "owner",
				executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
			},
		]);
	});
});
