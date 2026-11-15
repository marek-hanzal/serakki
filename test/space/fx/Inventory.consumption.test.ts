import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("Board consumption destroys the container and interior work while an independent Inventory survives save and completion", () => {
	const config = inventoryTestConfigFn();
	const energyUid = 301;
	const consumeUid = 302;
	config.counters = [
		{
			uid: energyUid,
			title: "Energy",
		},
	];
	config.items[U.token]!.counters = [
		{
			uid: energyUid,
			initial: 2,
			min: 0,
			max: 10,
		},
	];
	config.items[U.token]!.production = {
		lines: [
			{
				uid: consumeUid,
				title: "Consume",
				description: "Consume",
				ui: "default",
				runtimeMs: 100,
				runWhile: undefined,
				input: [
					{
						type: "materials",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: U.warehouse,
							},
						},
						quantity: 1,
					},
				],
				outcome: {
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: energyUid,
							delta: -1,
						},
						{
							type: "item",
							subject: "item",
							itemUid: U.token,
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
	const state = inventoryStateFn([
		{
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 1,
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.token,
			x: 0,
		},
		{
			id: 6,
			revision: 7,
			itemUid: U.upgrade,
			x: 2,
		},
	]);
	const container = state.items[0]!;
	const producer = state.items[1]!;
	const independentOwner = state.items[2]!;
	const home = state.currentSpace;
	const room = 8;
	const independent = 9;
	const previous = 10;
	state.currentSpace = room;
	state.previousSpace = previous;
	state.spaces.push(
		{
			id: room,
			ownerId: container.id,
			creatingDef: U.room,
			activeDef: U.room,
		},
		{
			id: independent,
			ownerId: independentOwner.id,
			creatingDef: U.room,
			activeDef: U.room,
		},
		{
			id: previous,
			ownerId: 0,
			creatingDef: U.room7,
			activeDef: U.room7,
		},
	);
	producer.counters = {
		[energyUid]: {
			min: 0,
			max: 10,
			value: 2,
		},
	};
	const interior = {
		id: 11,
		revision: 12,
		itemUid: U.token,
		counters: {
			[energyUid]: {
				min: 0,
				max: 10,
				value: 2,
			},
		},
		location: {
			space: room,
			position: {
				x: 0,
				y: 0,
			},
		},
	};
	const independentInterior = {
		id: 13,
		revision: 14,
		itemUid: U.token,
		counters: {
			[energyUid]: {
				min: 0,
				max: 10,
				value: 2,
			},
		},
		location: {
			space: independent,
			position: {
				x: 0,
				y: 0,
			},
		},
	};
	state.items.push(interior, independentInterior);
	state.jobs = [
		{
			id: 15,
			ownerItemId: interior.id,
			productionUid: consumeUid,
			durationMs: 100,
			remainingMs: 0,
		},
	];
	const checkpoint = inventoryCheckpointFn(state);
	const props = {
		ownerItemId: producer.id,
		productionUid: consumeUid,
	};
	const { started, saved } = Effect.runSync(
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
					const {
						job,
						runtime: candidate,
						facts,
					} = yield* startLineRuntimeFx({
						...props,
						runtime,
					});
					expect(
						candidate.items.find(({ id }) => id === producer.id)?.counters?.[energyUid]
							.value,
					).toBe(2);
					expect(
						candidate.items.some(({ id }) => id === container.id || id === interior.id),
					).toBe(false);
					expect(candidate.jobs).toEqual([
						job,
					]);
					expect(candidate.spaces.find(({ id }) => id === room)).toBeUndefined();
					expect(candidate.currentSpace).toBe(home);
					expect(facts.some((fact) => fact.type === "item:consumed")).toBe(true);
					return yield* Effect.fail("test-rejected-start");
				}),
			).pipe(Effect.result);
			expect(Result.isFailure(rejected)).toBe(true);
			expect(yield* readRuntimeFx()).toBe(before);
			expect(yield* transitions.read).toBe(receipt);
			// A failed candidate retains its issued ID consumption; the world and publication roll back.
			expect(
				fromRuntimeFn({
					runtime: yield* readRuntimeFx(),
				}),
			).toEqual(savedBefore);
			yield* startLineFx(props);
			const started = yield* readRuntimeFx();
			expect(started.items.map(({ id }) => id)).toEqual([
				producer.id,
				independentOwner.id,
				independentInterior.id,
			]);
			expect(started.currentSpace).toBe(home);
			expect(started.previousSpace).toBe(previous);
			expect((yield* transitions.read).events).toContainEqual({
				type: "current-space:changed",
				previousSpace: room,
				currentSpace: home,
				destroyedSpaceUid: U.room,
			});
			const saved = CheckpointSchema.parse(
				JSON.parse(
					JSON.stringify(
						readSavableCheckpointFn(yield* (yield* RuntimeStoreFx).readCheckpoint),
					),
				),
			);
			return {
				started,
				saved,
			};
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
	Effect.runSync(
		Effect.gen(function* () {
			const hydrated = yield* readRuntimeFx();
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(saved);
			expect(hydrated.jobs).toEqual(started.jobs);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1000,
			});
			const later = yield* readRuntimeFx();
			expect(later.jobs).toEqual([]);
			expect(
				later.items.find(({ id }) => id === producer.id)?.counters?.[energyUid].value,
			).toBe(1);
			expect(later.items.filter(({ item }) => item.uid === U.token)).toHaveLength(3);
			for (const survivor of [
				independentOwner,
				independentInterior,
			]) {
				const original = started.items.find((item) => item.id === survivor.id)!;
				expect(later.items.find((item) => item.id === survivor.id)).toMatchObject({
					id: survivor.id,
					item: original.item,
					location: original.location,
					counters: original.counters,
				});
			}
			expect(later.spaces).toEqual(started.spaces);
			expect(
				(yield* checkRuntimeFx({
					runtime: later,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config,
				checkpoint: saved,
			}),
		),
	);
});

it("removing both interaction participants destroys their Inventory but preserves an independent Board peer", () => {
	const config = inventoryTestConfigFn();
	config.counters = [
		{
			uid: 301,
			title: "Energy",
		},
	];
	config.items[U.upgrade]!.interactions = [
		{
			uid: 303,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.warehouse,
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
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 0,
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.upgrade,
			x: 1,
		},
		{
			id: 6,
			revision: 7,
			itemUid: U.token,
			x: 2,
		},
	]);
	const owner = state.items[0]!;
	const tool = state.items[1]!;
	const peer = state.items[2]!;
	const room = 8;
	state.spaces.push({
		id: room,
		ownerId: owner.id,
		creatingDef: U.room,
		activeDef: U.room,
	});
	state.items.push({
		id: 9,
		revision: 10,
		itemUid: U.token,
		location: {
			space: room,
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	const checkpoint = inventoryCheckpointFn(state);
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			yield* applyReceiveInventoryItemsFx(tool.id, owner.id);
			const after = yield* readRuntimeFx();
			expect(after.items).toEqual([
				before.items.find(({ id }) => id === peer.id),
			]);
			expect(after.spaces).toEqual([
				state.spaces[0],
			]);
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
});
