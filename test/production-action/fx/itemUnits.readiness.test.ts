import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { describe } from "vitest";
import { resolveActionUnitFx } from "~/production-action/fx/resolveActionUnitFx";
import {
	Effect,
	Result,
	board,
	expect,
	it,
	readLineRunFx,
	readRuntimeFx,
	run,
	spawnItemFx,
	startLineFx,
} from "./itemUnits.test/fixture";

describe("item units / readiness and selection", () => {
	it("preserves optional-cost guards and typed payer precedence", () => {
		const empty = run(readRuntimeFx());
		const unreadable = {
			...empty,
			get items(): typeof empty.items {
				throw new Error("A unit guard read the Runtime items.");
			},
		};
		const props = {
			ownerItemId: "missing-owner",
			reservedUnits: new Map<string, number>(),
			runtime: unreadable,
		};
		expect(
			Effect.runSync(
				resolveActionUnitFx({
					...props,
					units: undefined,
				}),
			),
		).toEqual({
			ready: true,
		});
		expect(
			Effect.runSync(
				resolveActionUnitFx({
					...props,
					units: {
						from: "target",
						cost: 1,
					},
				}),
			),
		).toEqual({
			ready: false,
		});
		for (const [from, itemId] of [
			[
				"self",
				"missing-owner",
			],
			[
				"target",
				"missing-target",
			],
		] as const) {
			const result = Effect.runSync(
				resolveActionUnitFx({
					...props,
					runtime: empty,
					units: {
						from,
						cost: 1,
					},
					targetItemId: "missing-target",
				}).pipe(Effect.result),
			);
			expect(Result.isFailure(result)).toBe(true);
			if (Result.isFailure(result))
				expect(result.failure).toMatchObject({
					_tag: "ItemNotFoundError",
					itemId,
				});
		}
		const queued = run(
			Effect.gen(function* () {
				const payer = yield* spawnItemFx({
					id: "queued-payer",
					itemUid: "units:self-well",
					location: board(1),
				});
				yield* enqueueLineFx({
					ownerItemId: payer.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:self-well:water",
					}),
				});
				const runtime = yield* readRuntimeFx();
				return {
					...runtime,
					items: runtime.items.map((item) =>
						item.id === payer.id
							? {
									...item,
									remainingUnits: 1,
								}
							: item,
					),
				};
			}),
		);
		expect(queued.jobs).toEqual([]);
		expect(queued.jobQueue).toHaveLength(1);
		expect(
			Effect.runSync(
				resolveActionUnitFx({
					ownerItemId: "other-actor",
					targetItemId: "queued-payer",
					units: {
						from: "target",
						cost: 1,
					},
					reservedUnits: new Map(),
					runtime: queued,
				}),
			),
		).toEqual({
			ready: true,
			plan: {
				itemId: "queued-payer",
				cost: 1,
			},
		});
	});
	it("keeps a line unready when aggregate self costs exceed remaining units", () => {
		const resolution = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:overdrawn",
					itemUid: "producer:overdrawn",
					location: board(0),
				});
				return yield* readLineRunFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:overdrawn:work",
					}),
				});
			}),
		);

		expect(resolution.ready).toBe(false);
		expect(resolution.input[0].resolution.ready).toBe(true);
		expect(resolution.input[1].resolution.ready).toBe(false);
		expect(resolution.plan).toBeUndefined();
	});
	it("aggregates repeated costs for one target before spending its units", () => {
		const result = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:double-target",
					itemUid: "producer:double-target",
					location: board(0),
				});
				const tree = yield* spawnItemFx({
					id: "runtime:tree",
					itemUid: "units:tree",
					location: board(1),
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:double-target:work",
					}),
				});
				return {
					runtime: yield* readRuntimeFx(),
					tree,
				};
			}),
		);

		expect(
			result.runtime.items.find((item) => item.id === result.tree.id)?.remainingUnits,
		).toBe(0);
		expect(result.runtime.jobs).toHaveLength(1);
	});
	it("reserves target units across inputs and selects the next eligible target", () => {
		const runtime = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:double-target",
					itemUid: "producer:double-target",
					location: board(0),
				});
				yield* spawnItemFx({
					id: "runtime:sapling:a",
					itemUid: "units:sapling",
					location: board(1),
				});
				yield* spawnItemFx({
					id: "runtime:sapling:b",
					itemUid: "units:sapling",
					location: board(0, 1),
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:double-target:saplings",
					}),
				});
				return yield* readRuntimeFx();
			}),
		);

		expect(runtime.items.filter((item) => item.item.uid === "units:sapling")).toHaveLength(2);
		expect(
			runtime.items
				.filter((item) => item.item.uid === "units:sapling")
				.every((item) => item.remainingUnits === 0),
		).toBe(true);
		expect(runtime.jobQueue).toEqual([]);
		expect(runtime.items.filter((item) => item.item.uid === "item:seed")).toHaveLength(2);
	});
});
