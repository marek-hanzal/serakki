import { Effect } from "effect";
import { expect, it } from "vitest";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it("sends interacted items into a room that an outcome created first", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const checkpoint = inventoryCheckpointFn(),
					owner = checkpoint.state.items[0]!,
					cargo = checkpoint.state.items[2]!;
				const fixture = yield* createInventoryExecutionFx();
				const entered = yield* fixture.enterFx(owner.id);
				yield* fixture.interactFx(cargo.id, owner.id);
				const after = yield* fixture.stateFx;
				expect(after.items.find(({ id }) => id === cargo.id)?.location.space).toBe(
					entered.currentSpace,
				);
				expect(after.spaces).toEqual(entered.spaces);
			}),
		),
	);
});
it("keeps transport separate when the interaction references another template", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				config.spaces.push({
					...structuredClone(config.spaces[0]!),
					uid: 28,
				});
				const drop = readOutcomeRollsFn(
					readOutcomeSetsFn(config.items[U.warehouse]!.interactions![0]!.dragged)[0],
				)[0].outcome[0];
				if (
					drop?.type !== "item" ||
					typeof drop.destination !== "object" ||
					drop.destination.type !== "inventory"
				)
					throw new Error("Missing authored Inventory drop.");
				drop.destination.spaceUid = 28;
				const checkpoint = inventoryCheckpointFn(),
					owner = checkpoint.state.items[0]!,
					cargo = checkpoint.state.items[2]!;
				const fixture = yield* createInventoryExecutionFx(config, checkpoint);
				const entered = yield* fixture.enterFx(owner.id);
				yield* fixture.interactFx(cargo.id, owner.id);
				const after = yield* fixture.stateFx;
				const hidden = after.spaces.find(
					({ ownerId, creatingDef }) => ownerId === owner.id && creatingDef === 28,
				);
				expect(hidden).toBeDefined();
				expect(hidden?.id).not.toBe(entered.currentSpace);
				expect(after.items.find(({ id }) => id === cargo.id)?.location.space).toBe(
					hidden?.id,
				);
				expect(after.currentSpace).toBe(entered.currentSpace);
				expect(after.spaces).toEqual([
					...entered.spaces,
					hidden,
				]);
			}),
		),
	);
});
it("drops near the occupied center of a new template room and shares it with subsequent navigation", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				config.spaces[0]!.width = 5;
				config.spaces[0]!.height = 3;
				config.spaces[0]!.board = [
					{
						itemUid: U.token,
						x: 2,
						y: 1,
					},
				];
				const checkpoint = inventoryCheckpointFn(),
					owner = checkpoint.state.items[0]!,
					cargo = checkpoint.state.items[2]!;
				const fixture = yield* createInventoryExecutionFx(config, checkpoint);
				yield* fixture.interactFx(cargo.id, owner.id);
				const after = yield* fixture.stateFx;
				const room = after.spaces.find(({ ownerId }) => ownerId === owner.id)!;
				expect(after.currentSpace).toBe(1);
				expect(after.previousSpace).toBeUndefined();
				expect(after.items.find(({ id }) => id === cargo.id)?.location).toEqual({
					space: room.id,
					position: {
						x: 2,
						y: 0,
					},
				});
				const entered = yield* fixture.enterFx(owner.id);
				expect(entered.currentSpace).toBe(room.id);
				expect(entered.items.map(({ id }) => id)).toEqual(after.items.map(({ id }) => id));
			}),
		),
	);
});
it("rolls back Inventory creation, owner binding and transport when enabled cells are full", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				config.spaces[0]!.mask = [
					{
						x: 1,
						y: 0,
					},
				];
				const fixture = yield* createInventoryExecutionFx(config);
				const { checkpoint: before, history: beforeHistory } =
					yield* fixture.execution.captureDiagnosticsFx;
				const result = yield* fixture.interactFx(
					before.state.items[2]!.id,
					before.state.items[0]!.id,
				);
				expect(result).toEqual({
					op: "interaction.execute",
					value: {
						kind: "reject",
						reason: "blocked",
						itemId: before.state.items[2]!.id,
						targetItemId: before.state.items[0]!.id,
					},
				});
				const { checkpoint: after, history: afterHistory } =
					yield* fixture.execution.captureDiagnosticsFx;
				expect(after.state).toEqual(before.state);
				expect(after.sequence).toBe(before.sequence);
				expect(after.random).toEqual(before.random);
				expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
				expect(afterHistory.entries.flatMap(({ events }) => events)).toEqual(
					beforeHistory.entries.flatMap(({ events }) => events),
				);
				expect(
					after.state.spaces.some(({ ownerId }) => ownerId === before.state.items[0]!.id),
				).toBe(false);
			}),
		),
	);
});
it("destroys the retired owner rooms and initializes independent successor rooms", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const checkpoint = inventoryCheckpointFn(
					inventoryStateFn([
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
					]),
				);
				const fixture = yield* createInventoryExecutionFx(
					inventoryTestConfigFn(),
					checkpoint,
				);
				const before = yield* fixture.enterFx(2);
				yield* fixture.interactFx(4, 2);
				const retired = yield* fixture.stateFx;
				const successor = retired.items.find(({ itemUid }) => itemUid === U.warehouse)!;
				expect(retired.items.some(({ id }) => id === 2)).toBe(false);
				expect(retired.spaces.some(({ id }) => id === before.currentSpace)).toBe(false);
				expect(retired.spaces.some(({ ownerId }) => ownerId === successor.id)).toBe(false);
				const after = yield* fixture.enterFx(successor.id);
				expect(after.currentSpace).not.toBe(before.currentSpace);
				const oldIds = new Set(
					before.items
						.filter(({ location }) => location.space === before.currentSpace)
						.map(({ id }) => id),
				);
				expect(after.items.some(({ id }) => oldIds.has(id))).toBe(false);
			}),
		),
	);
});
