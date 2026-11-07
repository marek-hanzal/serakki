import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("Board consumption destroys the container and interior work while an independent Inventory survives save and completion", () => {
	const config = inventoryTestConfigFn();
	config.items.token!.counters = [
		{
			uid: "energy",
			title: "Energy",
			initial: 2,
			min: 0,
			max: 10,
		},
	];
	config.items.token!.production = {
		maxQueueSize: 1,
		defaultLineUid: "consume-container",
		lines: [
			{
				uid: "consume-container",
				title: "Consume",
				ui: "default",
				runtimeMs: {
					base: 100,
				},
				input: [
					{
						type: "materials",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: "warehouse",
							},
						},
						quantity: 1,
					},
					{
						type: "counter",
						target: {
							type: "self",
						},
						counterUid: "energy",
						cost: 1,
					},
				],
				outcome: {
					type: "sequence",
					outcome: [
						{
							type: "item",
							subject: "item",
							itemUid: "token",
							placement: "drop",
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
				},
			},
		],
	};
	const home = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "container",
	});
	const independent = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "external-tool",
	});
	const previous = readSpaceInstanceIdFn({
		spaceUid: "room-7",
	});
	const state = inventoryStateFn([
		{
			id: "container",
			itemUid: "warehouse",
			x: 1,
		},
		{
			id: "producer",
			itemUid: "token",
			x: 0,
		},
		{
			id: "external-tool",
			itemUid: "upgrade",
			x: 2,
		},
	]);
	state.currentSpace = room;
	state.previousSpace = previous;
	state.spaceUidByInstance = {
		[home]: "home",
		[room]: "room",
		[independent]: "room",
		[previous]: "room-7",
	};
	state.items[0]!.inventories = {
		room,
	};
	state.items[1]!.counters = {
		energy: {
			value: 2,
		},
	};
	state.items[2]!.inventories = {
		room: independent,
	};
	state.items.push(
		{
			id: "interior-producer",
			itemUid: "token",
			counters: {
				energy: {
					value: 2,
				},
			},
			location: {
				scope: "board",
				space: room,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: "independent-interior",
			itemUid: "token",
			counters: {
				energy: {
					value: 2,
				},
			},
			location: {
				scope: "board",
				space: independent,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	);
	state.jobs = [
		{
			id: "work",
			ownerItemId: "interior-producer",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "consume-container",
			}),
			durationMs: 100,
			remainingMs: 0,
		},
	];
	const props = {
		ownerItemId: "producer",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "consume-container",
		}),
	};
	Effect.runSync(
		Effect.gen(function* () {
			const transitions = yield* CommittedTransitionsFx;
			const before = yield* readRuntimeFx();
			const receipt = yield* transitions.read;
			const savedBefore = structuredClone(
				fromRuntimeFn({
					runtime: before,
				}),
			);
			expect(
				(yield* checkRuntimeFx({
					runtime: before,
				})).issues,
			).toEqual([]);
			const rejected = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const [job, candidate, facts] = yield* startLineRuntimeFx({
						...props,
						runtime,
					});
					expect(
						candidate.items.find(({ id }) => id === "producer")?.counters?.energy.value,
					).toBe(1);
					expect(
						candidate.items.some(
							({ id }) => id === "container" || id === "interior-producer",
						),
					).toBe(false);
					expect(candidate.jobs).toEqual([
						job,
					]);
					expect(candidate.spaceUidByInstance[room]).toBeUndefined();
					expect(candidate.currentSpace).toBe(home);
					expect(facts.some((fact) => fact.type === "item:consumed")).toBe(true);
					return yield* Effect.fail("test-rejected-start");
				}),
			).pipe(Effect.result);
			expect(Result.isFailure(rejected)).toBe(true);
			expect(yield* readRuntimeFx()).toBe(before);
			expect(yield* transitions.read).toBe(receipt);
			expect(
				fromRuntimeFn({
					runtime: yield* readRuntimeFx(),
				}),
			).toEqual(savedBefore);
			yield* startLineFx(props);
			const started = yield* readRuntimeFx();
			expect(started.items.map(({ id }) => id)).toEqual([
				"producer",
				"external-tool",
				"independent-interior",
			]);
			expect(started.currentSpace).toBe(home);
			expect(started.previousSpace).toBe(previous);
			expect((yield* transitions.read).events).toContainEqual({
				type: "current-space:changed",
				previousSpace: room,
				currentSpace: home,
				destroyedSpaceUid: "room",
			});
			const saved = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: started,
						}),
					),
				),
			);
			const hydrated = yield* fromStateFx({
				state: saved,
			});
			expect(
				fromRuntimeFn({
					runtime: hydrated,
				}),
			).toEqual(saved);
			expect(hydrated.jobs).toEqual(started.jobs);
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					hydrated,
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1000,
			});
			const later = yield* readRuntimeFx();
			expect(later.jobs).toEqual([]);
			expect(later.items.find(({ id }) => id === "producer")?.counters?.energy.value).toBe(1);
			expect(later.items.filter(({ item }) => item.uid === "token")).toHaveLength(3);
			for (const id of [
				"external-tool",
				"independent-interior",
			]) {
				const original = started.items.find((item) => item.id === id)!;
				expect(later.items.find((item) => item.id === id)).toMatchObject({
					id,
					item: original.item,
					location: original.location,
					inventories: original.inventories,
					counters: original.counters,
				});
			}
			expect(later.spaceUidByInstance).toEqual(started.spaceUidByInstance);
			expect(
				(yield* checkRuntimeFx({
					runtime: later,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});

it("removing both interaction participants destroys their Inventory but preserves an independent Board peer", () => {
	const config = inventoryTestConfigFn();
	config.items.upgrade!.interactions = [
		{
			uid: "remove-both",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "warehouse",
			},
			dragged: {
				type: "sequence",
				outcome: [
					{
						type: "remove",
					},
				],
			},
			receiver: {
				type: "sequence",
				outcome: [
					{
						type: "remove",
					},
				],
			},
		},
	];
	const state = inventoryStateFn([
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
		{
			id: "tool",
			itemUid: "upgrade",
			x: 1,
		},
		{
			id: "peer",
			itemUid: "token",
			x: 2,
		},
	]);
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "first",
	});
	state.items[0]!.inventories = {
		room,
	};
	state.spaceUidByInstance[room] = "room";
	state.items.push({
		id: "interior",
		itemUid: "token",
		location: {
			scope: "board",
			space: room,
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			yield* applyReceiveInventoryItemsFx("tool", "first");
			const after = yield* readRuntimeFx();
			expect(after.items).toEqual([
				before.items.find(({ id }) => id === "peer"),
			]);
			expect(after.spaceUidByInstance).toEqual({
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			});
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});
