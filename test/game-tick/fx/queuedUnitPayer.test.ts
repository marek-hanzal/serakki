import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { board } from "~test/production-action/fx/itemUnits.test/fixture";
import { createConfig } from "./queuedUnitPayer.test/fixture";
import { waitFor } from "~test/game-session/fx/createGameSession.test/fixture";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";

it("accepts a final-unit payment from a queued payer without destroying its intent or freezing the session", async () => {
	const config = createConfig();
	const state = Effect.runSync(
		Effect.gen(function* () {
			const diagnostics = yield* validateGameConfigFx({
				config,
				provenance: {
					items: {},
				},
			});
			expect(diagnostics.filter((diagnostic) => diagnostic.severity === "error")).toEqual([]);
			for (const [id, x] of [
				[
					"consumer",
					0,
				],
				[
					"payer",
					1,
				],
				[
					"independent",
					3,
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: id,
					location: board(x),
				});
			}
			yield* enqueueLineFx({
				ownerItemId: "consumer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "payer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "wait",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "independent",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "independent-free",
				}),
			});
			return fromRuntimeFn({
				runtime: yield* readRuntimeFx(),
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		state,
		tickIntervalMs: 5,
	});
	try {
		await waitFor(
			() =>
				session.getSnapshotFn().jobs.some((job) => job.ownerItemId === "independent") ||
				session.getFatalErrorFn() !== null,
		);
		expect(session.getFatalErrorFn()).toBeNull();
		const blocked = session.getSnapshotFn();
		expect(blocked.jobs.map((job) => job.ownerItemId)).toEqual([
			"consumer",
			"independent",
		]);
		expect(blocked.jobQueue).toEqual(
			state.jobQueue.filter((request) => request.ownerItemId === "payer"),
		);
		expect(blocked.items.find((item) => item.id === "payer")).toMatchObject({
			remainingUnits: 0,
			location: board(1),
		});
		await session.runFn(
			clearItemJobQueueFx({
				ownerItemId: "payer",
			}),
		);
		await waitFor(
			() =>
				session.getSnapshotFn().jobs.some((job) => job.ownerItemId === "consumer") ||
				session.getFatalErrorFn() !== null,
		);
		expect(session.getFatalErrorFn()).toBeNull();
		expect(
			session.getSnapshotFn().items.find((item) => item.id === "payer")?.remainingUnits,
		).toBe(0);
		expect(session.getSnapshotFn().jobs.map((job) => job.ownerItemId)).toEqual([
			"consumer",
			"independent",
		]);
		expect(session.getSnapshotFn().jobQueue).toEqual([]);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});

it("aggregates earlier costs against a queued payer before selecting an alternate source", () => {
	Effect.runSync(
		Effect.gen(function* () {
			for (const [id, itemId, x, y] of [
				[
					"consumer",
					"consumer",
					0,
					0,
				],
				[
					"queued",
					"payer",
					1,
					0,
				],
				[
					"alternate",
					"payer",
					0,
					1,
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: itemId,
					location: board(x, y),
				});
			}
			yield* enqueueLineFx({
				ownerItemId: "consumer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "queued",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "wait",
				}),
			});
			const before = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const after = yield* readRuntimeFx();
			expect(after.jobs.map((job) => job.ownerItemId)).toEqual([
				"consumer",
			]);
			expect(after.jobQueue).toEqual(
				before.jobQueue.filter((request) => request.ownerItemId === "queued"),
			);
			expect(after.items.find((item) => item.id === "queued")).toMatchObject({
				remainingUnits: 0,
			});
			const alternate = after.items.find((item) => item.id === "alternate")!;
			expect(readItemRemainingUnitsFn(alternate)).toBe(2);
		}).pipe(
			useGameFx({
				config: createConfig(2, 2),
			}),
		),
	);
});

it("lets a self-targeted final unit start while preserving its cell and later pending intent", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "payer",
				itemUid: "payer",
				location: board(0),
			});
			yield* enqueueLineFx({
				ownerItemId: "payer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "self",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "payer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "wait",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items[0]).toMatchObject({
				id: "payer",
				remainingUnits: 0,
				location: board(0),
			});
			expect(runtime.jobs[0]).toMatchObject({
				ownerItemId: "payer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "self",
				}),
			});
			expect(runtime.jobs[0].depletedOwner).toBe(true);
			expect(runtime.jobQueue).toMatchObject([
				{
					ownerItemId: "payer",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "wait",
					}),
				},
			]);
		}).pipe(
			useGameFx({
				config: createConfig(),
			}),
		),
	);
});

it("keeps an externally depleted payer on the Board while its accepted Production continues", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "consumer",
				itemUid: "consumer",
				location: board(0),
			});
			yield* spawnItemFx({
				id: "payer",
				itemUid: "payer",
				location: board(1),
			});
			yield* enqueueLineFx({
				ownerItemId: "payer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "free",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			yield* enqueueLineFx({
				ownerItemId: "payer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "wait",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "consumer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.find((item) => item.id === "payer")).toMatchObject({
				remainingUnits: 0,
				location: board(1),
			});
			expect(runtime.jobs.map((job) => job.ownerItemId)).toEqual([
				"payer",
				"consumer",
			]);
			expect(
				runtime.jobs.find((job) => job.ownerItemId === "payer")?.depletedOwner,
			).toBeUndefined();
			expect(runtime.jobQueue).toMatchObject([
				{
					ownerItemId: "payer",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "wait",
					}),
				},
			]);
		}).pipe(
			useGameFx({
				config: createConfig(),
			}),
		),
	);
});
