import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it("replaces one Board and its Inventory tree while retaining another Space's exact work", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn(),
					state = inventoryStateFn();
				config.spaces.find(({ uid }) => uid === U.room7)!.board = [
					{
						itemUid: U.token,
						x: 1,
						y: 0,
					},
				];
				config.items[U.token]!.interval = [
					{
						uid: 301,
						intervalMs: 10000,
						type: "sequence",
						outcome: [],
					},
				];
				state.spaces.push(
					{
						id: 8,
						ownerId: 0,
						creatingDef: U.initial,
						activeDef: U.initial,
					},
					{
						id: 9,
						ownerId: 2,
						creatingDef: U.room,
						activeDef: U.room,
					},
				);
				state.items[1]!.location.space = 8;
				state.items[2]!.schedule = {
					301: {
						remainingMs: 9000,
					},
				};
				state.items.push({
					id: 10,
					revision: 11,
					itemUid: U.token,
					location: {
						space: 9,
						position: {
							x: 0,
							y: 0,
						},
					},
					schedule: {
						301: {
							remainingMs: 8000,
						},
					},
				});
				state.jobs = [
					{
						id: 12,
						ownerItemId: 2,
						productionUid: U.enter,
						durationMs: 700,
						remainingMs: 500,
					},
					{
						id: 13,
						ownerItemId: 4,
						productionUid: U.enter,
						durationMs: 900,
						remainingMs: 800,
					},
				];
				const fixture = yield* createInventoryExecutionFx(
					config,
					inventoryCheckpointFn(state),
				);
				const before = yield* fixture.stateFx;
				yield* fixture.commandFx({
					op: "studio.resetSpace",
					payload: {
						space: 1,
						spaceUid: U.room7,
					},
				});
				const after = yield* fixture.stateFx;
				expect(after.items.find(({ id }) => id === 4)).toEqual(
					before.items.find(({ id }) => id === 4),
				);
				expect(after.jobs).toEqual([
					before.jobs[1],
				]);
				expect(
					after.items.some(({ id }) =>
						[
							2,
							6,
							10,
						].includes(id),
					),
				).toBe(false);
				expect(after.spaces).toEqual([
					{
						id: 1,
						ownerId: 0,
						creatingDef: U.home,
						activeDef: U.room7,
					},
					before.spaces[1],
				]);
				expect(after.items.filter(({ id }) => id !== 4)).toMatchObject([
					{
						itemUid: U.token,
						location: {
							space: 1,
							position: {
								x: 1,
								y: 0,
							},
						},
						schedule: {
							301: {
								remainingMs: 10000,
							},
						},
					},
				]);
				const saved = yield* fixture.checkpointFx;
				const restored = yield* createInventoryExecutionFx(config, saved);
				expect(yield* restored.checkpointFx).toEqual(saved);
			}),
		),
	);
});
