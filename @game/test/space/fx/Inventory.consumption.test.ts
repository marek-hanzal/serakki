// long-file: 321 lines; two Board-consumption scenarios each need a complete nested Inventory checkpoint.
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it.effect(
	"Board consumption destroys the container and interior work while an independent Inventory survives save and completion",
	() =>
		Effect.gen(function* () {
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
			const fixture = yield* createInventoryExecutionFx(config, checkpoint);
			const before = yield* fixture.checkpointFx;
			yield* fixture.startFx(producer.id, consumeUid);
			const started = yield* fixture.stateFx;
			expect(started.items.map(({ id }) => id)).toEqual([
				producer.id,
				independentOwner.id,
				independentInterior.id,
			]);
			expect(started.currentSpace).toBe(home);
			expect(started.previousSpace).toBe(previous);
			expect(started.spaces.some(({ id }) => id === room)).toBe(false);
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0]?.ownerItemId).toBe(producer.id);
			expect(
				started.items.find(({ id }) => id === producer.id)?.counters?.[energyUid]?.value,
			).toBe(2);
			expect(yield* fixture.navigationFx).toEqual([
				{
					type: "current-space:changed",
					previousSpace: room,
					currentSpace: home,
					destroyedSpaceUid: U.room,
				},
			]);
			expect((yield* fixture.checkpointFx).random).toEqual(before.random);
			const saved = yield* fixture.checkpointFx;
			const restored = yield* createInventoryExecutionFx(config, saved);
			expect(yield* restored.checkpointFx).toEqual(saved);
			yield* restored.advanceFx(10);
			const later = yield* restored.stateFx;
			expect(later.jobs).toEqual([]);
			expect(
				later.items.find(({ id }) => id === producer.id)?.counters?.[energyUid]?.value,
			).toBe(1);
			expect(later.items.filter(({ itemUid }) => itemUid === U.token)).toHaveLength(3);
			for (const survivor of [
				independentOwner,
				independentInterior,
			])
				expect(later.items.find(({ id }) => id === survivor.id)).toEqual(
					started.items.find(({ id }) => id === survivor.id),
				);
			expect(later.spaces).toEqual(started.spaces);
		}),
);

it.effect(
	"removing both interaction participants destroys their Inventory but preserves an independent Board peer",
	() =>
		Effect.gen(function* () {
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
			const fixture = yield* createInventoryExecutionFx(config, checkpoint);
			const before = yield* fixture.stateFx;
			yield* fixture.interactFx(tool.id, owner.id);
			const after = yield* fixture.stateFx;
			expect(after.items).toEqual([
				before.items.find(({ id }) => id === peer.id),
			]);
			expect(after.spaces).toEqual([
				state.spaces[0],
			]);
		}),
);
