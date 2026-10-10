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
	unitsConfig,
} from "./itemUnits.test/fixture";

describe("item units / readiness and selection", () => {
	it("preserves optional-cost guards, typed payer precedence and ordinary first-identity reads", () => {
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

		// Non-admitted duplicate identities probe the ordinary reader boundary, not Runtime admission.
		const first = {
			id: "payer",
			item: unitsConfig.items["units:tree"],
			location: board(1),
			revision: "first",
			remainingUnits: 1,
		};
		const second = {
			...first,
			revision: "second",
			remainingUnits: 0,
		};
		const read = (items: typeof empty.items) =>
			Effect.runSync(
				resolveActionUnitFx({
					...props,
					runtime: {
						...empty,
						items,
					},
					units: {
						from: "target",
						cost: 1,
					},
					targetItemId: first.id,
				}),
			);
		expect(
			read([
				first,
				second,
			]),
		).toEqual({
			ready: true,
			plan: {
				itemId: "payer",
				cost: 1,
			},
		});
		expect(
			read([
				second,
				first,
			]),
		).toEqual({
			ready: false,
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
					lineUid: "line:overdrawn:work",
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
					lineUid: "line:double-target:work",
				});
				return {
					runtime: yield* readRuntimeFx(),
					tree,
				};
			}),
		);

		expect(result.runtime.items.some((item) => item.id === result.tree.id)).toBe(false);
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
					lineUid: "line:double-target:saplings",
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
		expect(
			runtime.jobQueue.filter((request) => request.lineUid === "line:sapling:depletion"),
		).toHaveLength(2);
	});
});
