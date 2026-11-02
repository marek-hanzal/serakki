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
	it("aborts a Job only when a held material Lifetime explicitly removes it", () => {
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
					config: createTemporaryMaterialLifecycleTestConfig(1_000, 2),
				}),
			),
		);
		expect(result.continued.runtime.jobs).toEqual([]);
		expect(result.continued.runtime.items.some((item) => item.item.uid === "temporary")).toBe(
			false,
		);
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

	it("lets job completion win when the job and its temporary material finish together", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const temporary = yield* spawnTemporaryFx({
					id: "runtime:temporary",
					x: 1,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				yield* storeTemporaryFx(temporary);
				yield* startLineFx({
					ownerItemId: "runtime:owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
				});
				return yield* advanceStepsFx({
					count: 4,
					runtime: yield* readRuntimeFx(),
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
					config: createTemporaryMaterialLifecycleTestConfig(),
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
