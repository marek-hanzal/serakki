import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createTemporaryMaterialLifecycleTestConfig } from "~test/item-schedule/fx/temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { queryFx } from "~/item-query/fx/queryFx";

const board = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});

const advanceStepsFx = Effect.fn("advanceTemporaryMaterialTestStepsFx")(function* ({
	count,
	runtime,
}: {
	readonly count: number;
	readonly runtime: RuntimeSchema.Type;
}) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	for (let index = 0; index < count; index += 1) {
		const step = yield* advanceRuntimeStepFx(draft);
		draft = step.runtime;
		facts.push(...step.facts);
	}
	return {
		events: projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: draft,
			facts,
		}),
		runtime: draft,
	};
});

const spawnOwnerFx = Effect.fn("spawnTemporaryMaterialTestOwnerFx")(function* () {
	return yield* spawnItemFx({
		id: "runtime:owner",
		itemUid: "owner",
		location: board(0),
	});
});

const spawnTemporaryFx = Effect.fn("spawnTemporaryMaterialTestItemFx")(function* ({
	id,
	x,
}: {
	readonly id: string;
	readonly x: number;
}) {
	return yield* spawnItemFx({
		id,
		itemUid: "temporary",
		location: board(x),
	});
});

const storeTemporaryFx = Effect.fn("storeTemporaryMaterialTestItemFx")(function* ({
	id,
	revision,
}: {
	readonly id: string;
	readonly revision: string;
}) {
	yield* bufferInputMaterialForTestFx({
		ownerItemId: "runtime:owner",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:owner",
		}),
		inputIndex: 0,
		sourceItemId: id,
		sourceItemRevision: revision,
	});
});

describe("temporary material lifecycle", () => {
	it("aborts a Job only when a reserved material Lifetime explicitly removes it", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const older = yield* spawnTemporaryFx({
					id: "runtime:temporary:older",
					x: 1,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const younger = yield* spawnTemporaryFx({
					id: "runtime:temporary:younger",
					x: 2,
				});
				yield* storeTemporaryFx(older);
				yield* storeTemporaryFx(younger);
				yield* startLineFx({
					ownerItemId: "runtime:owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
				});
				const continued = yield* advanceStepsFx({
					count: 4,
					runtime: yield* readRuntimeFx(),
				});
				const completed = yield* advanceStepsFx({
					count: 6,
					runtime: continued.runtime,
				});
				return {
					completed,
					continued,
				};
			}).pipe(
				useGameFx({
					config: createTemporaryMaterialLifecycleTestConfig(1_000, 2, "reserve"),
				}),
			),
		);
		expect(result.continued.runtime.jobs).toEqual([]);
		expect(
			result.continued.runtime.items.find((item) => item.id === "runtime:temporary:older"),
		).toBeUndefined();
		expect(
			result.continued.runtime.items.find((item) => item.id === "runtime:temporary:younger"),
		).toMatchObject({
			location: {
				scope: "board",
			},
			schedule: {
				remainingDurationMs: 200,
			},
		});
		expect(
			result.continued.events.some(
				(event) => event.type === GameEventEnumSchema.enum.JobAborted,
			),
		).toBe(true);
		expect(
			result.continued.events.some(
				(event) => event.type === GameEventEnumSchema.enum.ItemDisappeared,
			),
		).toBe(false);
		expect(result.completed.runtime.jobs).toEqual([]);
		expect(result.completed.runtime.items.some((item) => item.item.uid === "product")).toBe(
			false,
		);
		expect(result.completed.runtime.items.some((item) => item.item.uid === "residue")).toBe(
			true,
		);
	});

	it("retires near-expiry Consume at start and finishes hydrated paid work without lifetime outcomes", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const temporary = yield* spawnTemporaryFx({
					id: "runtime:temporary",
					x: 1,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 500,
				});
				yield* storeTemporaryFx(temporary);
				expect(
					(yield* readRuntimeFx()).items.find((item) => item.id === temporary.id)
						?.schedule?.remainingDurationMs,
				).toBe(100);
				yield* startLineFx({
					ownerItemId: "runtime:owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
				});
				const started = yield* readRuntimeFx();
				expect(started.items.find((item) => item.id === temporary.id)).toBeUndefined();
				expect(
					yield* queryFx({
						origin: board(0),
						candidates: "physical",
						query: {
							selector: {
								type: "item",
								itemUid: "temporary",
							},
							distance: "spaces",
						},
					}),
				).toEqual([]);
				const saved = StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: started,
							}),
						),
					),
				);
				expect(saved.items.find((item) => item.id === temporary.id)).toBeUndefined();
				const hydrated = yield* fromStateFx({
					state: saved,
				});
				expect(hydrated.jobs).toEqual(started.jobs);
				return yield* advanceStepsFx({
					count: 4,
					runtime: hydrated,
				});
			}).pipe(
				useGameFx({
					config: createTemporaryMaterialLifecycleTestConfig(400),
				}),
			),
		);

		expect(runtime.runtime.jobs).toEqual([]);
		expect(runtime.runtime.items.some((item) => item.item.uid === "product")).toBe(true);
		expect(runtime.runtime.items.some((item) => item.item.uid === "residue")).toBe(false);
		expect(runtime.runtime.items.some((item) => item.item.uid === "temporary")).toBe(false);
		expect(
			runtime.events.filter((event) => event.type === GameEventEnumSchema.enum.JobCompleted),
		).toHaveLength(1);
		expect(
			runtime.events.some((event) => event.type === GameEventEnumSchema.enum.JobAborted),
		).toBe(false);
		expect(
			runtime.events.some((event) => event.type === GameEventEnumSchema.enum.ItemExpired),
		).toBe(false);
	});

	it("rolls back a blocked material reaction once while its Production keeps earning time", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const temporary = yield* spawnTemporaryFx({
					id: "runtime:temporary",
					x: 1,
				});
				yield* storeTemporaryFx(temporary);
				yield* startLineFx({
					ownerItemId: "runtime:owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
				});
				yield* spawnItemFx({
					id: "runtime:blocker:one",
					itemUid: "blocker",
					location: board(1),
				});
				yield* spawnItemFx({
					id: "runtime:blocker:two",
					itemUid: "blocker",
					location: board(2),
				});
				const blocked = yield* advanceStepsFx({
					count: 6,
					runtime: yield* readRuntimeFx(),
				});
				const stillBlocked = yield* advanceStepsFx({
					count: 2,
					runtime: blocked.runtime,
				});
				return {
					blocked,
					stillBlocked,
				};
			}).pipe(
				useGameFx({
					config: createTemporaryMaterialLifecycleTestConfig(1_000, 1, "reserve"),
				}),
			),
		);

		expect(result.blocked.runtime.jobs).toEqual([
			expect.objectContaining({
				remainingMs: 400,
			}),
		]);
		expect(result.stillBlocked.runtime.jobs).toEqual([
			expect.objectContaining({
				remainingMs: 200,
			}),
		]);
		expect(result.stillBlocked.runtime.items).toContainEqual(
			expect.objectContaining({
				id: "runtime:temporary",
				schedule: {
					remainingDurationMs: 0,
				},
			}),
		);
		expect(result.stillBlocked.runtime.items.some((item) => item.item.uid === "residue")).toBe(
			false,
		);
	});
});
