import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";

import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { createTemporaryLifetimeTestConfig } from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

const config = createTemporaryLifetimeTestConfig();

const spawnTemporaryFx = Effect.fn("spawnTemporaryFx")(function* ({
	id = "runtime:temporary",
	itemId = "temporaryPlain",
	x = 0,
}: {
	id?: string;
	itemId?: string;
	x?: number;
}) {
	return yield* spawnItemFx({
		id,
		itemUid: itemId,
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x,
				y: 0,
			},
		},
	});
});

const spawnBlockerFx = Effect.fn("spawnBlockerFx")(function* (id: string, x: number) {
	return yield* spawnItemFx({
		id,
		itemUid: "blocker",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x,
				y: 0,
			},
		},
	});
});

describe("temporary item lifetime", () => {
	it("starts at authored duration and consumes an empty Lifetime without implicit removal", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const spawned = yield* spawnTemporaryFx({});
				const initial = yield* readRuntimeFx();
				const first = yield* advanceRuntimeStepFx(initial);
				const second = yield* advanceRuntimeStepFx(first.runtime);
				const third = yield* advanceRuntimeStepFx(second.runtime);
				const fourth = yield* advanceRuntimeStepFx(third.runtime);
				const fifth = yield* advanceRuntimeStepFx(fourth.runtime);
				const sixth = yield* advanceRuntimeStepFx(fifth.runtime);
				return {
					spawned,
					first,
					second,
					third,
					fourth,
					fifth,
					sixth,
					sixthEvents: projectCommittedEngineFactsFn({
						previousRuntime: fifth.runtime,
						runtime: sixth.runtime,
						facts: sixth.facts,
					}),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.spawned.schedule?.remainingDurationMs).toBe(600);
		expect(result.first.runtime.items[0]?.schedule?.remainingDurationMs).toBe(500);
		expect(result.first.runtime.items[0]?.revision).toBe(result.spawned.revision);
		expect(result.second.runtime.items[0]?.schedule?.remainingDurationMs).toBe(400);
		expect(result.third.runtime.items[0]?.schedule?.remainingDurationMs).toBe(300);
		expect(result.fourth.runtime.items[0]?.schedule?.remainingDurationMs).toBe(200);
		expect(result.fifth.runtime.items[0]?.schedule?.remainingDurationMs).toBe(100);
		expect(result.sixth.runtime.items).toHaveLength(1);
		expect(result.sixth.runtime.items[0]).toMatchObject({
			id: result.spawned.id,
			revision: result.spawned.revision,
			schedule: {
				remainingDurationMs: 0,
			},
		});
		expect(result.sixthEvents).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemExpired,
				itemId: result.spawned.id,
				itemUid: result.spawned.item.uid,
				location: result.spawned.location,
			},
		]);
	});

	it("keeps a temporary item draggable across passive lifetime ticks", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const spawned = yield* spawnTemporaryFx({});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: spawned.id,
						revision: spawned.revision,
						location: spawned.location,
					},
					target: {
						kind: "slot",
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
						occupant: null,
					},
				});
				return {
					outcome,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.outcome).toMatchObject({
			kind: "move",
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
		expect(result.runtime.items[0]?.schedule?.remainingDurationMs).toBe(500);
	});

	it("persists and restores the remaining duration with a fresh revision", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const spawned = yield* spawnTemporaryFx({});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const runtime = yield* readRuntimeFx();
				const state = fromRuntimeFn({
					runtime,
				});
				const restored = yield* fromStateFx({
					state,
				});
				return {
					restored: restored.items[0],
					spawned,
					state: state.items[0],
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.state?.schedule?.remainingDurationMs).toBe(400);
		expect(result.restored?.schedule?.remainingDurationMs).toBe(400);
		expect(result.restored?.revision).not.toBe(result.spawned.revision);
	});

	it("publishes a one-shot timer output without implicit removal or a Production Job", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const temporary = yield* spawnTemporaryFx({
					itemId: "temporaryOutput",
					x: 2,
				});
				const initial = yield* readRuntimeFx();
				const first = yield* advanceRuntimeStepFx(initial);
				const second = yield* advanceRuntimeStepFx(first.runtime);
				const third = yield* advanceRuntimeStepFx(second.runtime);
				const fourth = yield* advanceRuntimeStepFx(third.runtime);
				const fifth = yield* advanceRuntimeStepFx(fourth.runtime);
				const sixth = yield* advanceRuntimeStepFx(fifth.runtime);
				const seventh = yield* advanceRuntimeStepFx(sixth.runtime);
				const outcome = seventh.runtime.items.find((item) => item.item.uid === "result");
				if (outcome === undefined) throw new Error("Expected expiry outcome.");
				return {
					outcome,
					temporary,
					expiry: sixth,
					later: seventh,
					expiryEvents: projectCommittedEngineFactsFn({
						previousRuntime: fifth.runtime,
						runtime: sixth.runtime,
						facts: sixth.facts,
					}),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.expiryEvents).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemExpired,
				itemId: result.temporary.id,
				itemUid: result.temporary.item.uid,
				location: result.temporary.location,
			},
			{
				type: GameEventEnumSchema.enum.ItemSpawned,
				itemId: result.outcome.id,
				itemUid: "result",
				originItemId: result.temporary.id,
				location: result.outcome.location,
			},
		]);
		expect(result.expiry.runtime.items.some((item) => item.id === result.temporary.id)).toBe(
			true,
		);
		expect(result.later.facts).toEqual([]);
		expect(result.expiry.runtime.jobs).toEqual([]);
		expect(result.expiry.runtime.jobQueue).toEqual([]);
		expect(result.outcome.location).not.toEqual(result.temporary.location);
		expect(result.outcome.id).not.toBe(result.temporary.id);
	});

	it("does not retroactively age a temporary item created during the current step", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				const producer = yield* spawnItemFx({
					id: "runtime:producer",
					itemUid: "producer",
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
				yield* startLineFx({
					ownerItemId: producer.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:producer:temporary",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(runtime.items).toContainEqual(
			expect.objectContaining({
				item: expect.objectContaining({
					uid: "temporaryPlain",
				}),
				schedule: {
					remainingDurationMs: 600,
				},
			}),
		);
	});

	it("reports temporary duration state attached to a non-temporary item", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const blocker = yield* spawnBlockerFx("runtime:blocker", 0);
				const runtime = yield* readRuntimeFx();
				return yield* checkRuntimeFx({
					runtime: {
						...runtime,
						items: runtime.items.map((item) =>
							item.id === blocker.id
								? {
										...item,
										schedule: {
											remainingDurationMs: 400,
										},
									}
								: item,
						),
					},
				});
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.issues).toEqual([
			{
				type: RuntimeCheckIssueEnumSchema.enum.ItemSchedule,
				itemId: "runtime:blocker",
				reason: "unexpected-state",
			},
		]);
	});
});
