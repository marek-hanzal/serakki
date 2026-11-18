import { Effect } from "effect";
import { expect, it } from "vitest";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it("keeps two equally weighted template Inventories separate and destroys both with their owner", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				config.spaces.push({
					...structuredClone(config.spaces[0]!),
					uid: 28,
				});
				const first = structuredClone(
					readOutcomeSetsFn(
						config.items[U.warehouse]!.production!.lines[0]!.outcome!,
					)[0]!,
				);
				if (!("weight" in first)) throw new Error("Missing weighted alternative.");
				const second = structuredClone(first);
				first.weight = 1;
				second.weight = 1;
				const navigation = readOutcomeRollsFn(second)[0]!.outcome[0]!;
				if (navigation.type !== "space" || typeof navigation.space !== "object")
					throw new Error("Missing Inventory destination.");
				navigation.space.spaceUid = 28;
				config.items[U.warehouse]!.production!.lines[0]!.outcome = {
					type: "roll-set",
					sets: [
						first,
						second,
					],
				};
				const checkpoint = inventoryCheckpointFn();
				checkpoint.random = [
					1,
					2,
					2097152,
					4,
				];
				const fixture = yield* createInventoryExecutionFx(config, checkpoint);
				const one = yield* fixture.enterFx(2),
					two = yield* fixture.enterFx(2);
				expect(two.currentSpace).not.toBe(one.currentSpace);
				const bindings = [
					{
						id: one.currentSpace,
						ownerId: 2,
						creatingDef: U.room,
						activeDef: U.room,
					},
					{
						id: two.currentSpace,
						ownerId: 2,
						creatingDef: 28,
						activeDef: 28,
					},
				];
				expect(two.spaces.filter(({ ownerId }) => ownerId === 2)).toEqual(bindings);
				expect(
					two.items.filter(
						({ location }) =>
							location.space === one.currentSpace ||
							location.space === two.currentSpace,
					),
				).toHaveLength(2);
				const saved = yield* fixture.checkpointFx;
				const restored = yield* createInventoryExecutionFx(config, saved);
				expect(yield* restored.checkpointFx).toEqual(saved);
				const removed = yield* restored.removeFx(2);
				expect(removed.currentSpace).toBe(1);
				expect(removed.spaces).toEqual(checkpoint.state.spaces);
				expect(
					removed.items.some(
						({ location }) =>
							location.space === one.currentSpace ||
							location.space === two.currentSpace,
					),
				).toBe(false);
			}),
		),
	);
});
it("rejects a template UID outside the positive authored numeric range", () => {
	const config = inventoryTestConfigFn();
	const destination = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome[0]!;
	if (destination.type !== "space" || typeof destination.space !== "object")
		throw new Error("Missing Inventory destination.");
	destination.space.spaceUid = 0;
	expect(ItemSchema.safeParse(config.items[U.warehouse]).success).toBe(false);
});
it("keeps a shared global room and exact owner rooms separate through re-entry and save/load", async () => {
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
				const line = config.items[U.warehouse]!.production!.lines[0]!;
				config.items[U.warehouse]!.production!.lines.push({
					...line,
					uid: 301,
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: U.room,
								},
							},
						],
					},
				});
				const fixture = yield* createInventoryExecutionFx(config);
				const global = yield* fixture.completeLineFx(2, 301);
				const globalToken = global.items.find(
					({ location }) => location.space === global.currentSpace,
				)!;
				yield* fixture.removeFx(globalToken.id);
				const globalAgain = yield* fixture.completeLineFx(2, 301);
				expect(globalAgain.currentSpace).toBe(global.currentSpace);
				expect(
					globalAgain.items.filter(
						({ location }) => location.space === global.currentSpace,
					),
				).toEqual([]);
				const one = yield* fixture.enterFx(2);
				const firstToken = one.items.find(
					({ location }) => location.space === one.currentSpace,
				)!;
				yield* fixture.removeFx(firstToken.id);
				const repeated = yield* fixture.enterFx(2);
				expect(repeated.currentSpace).toBe(one.currentSpace);
				expect(
					repeated.items.filter(({ location }) => location.space === one.currentSpace),
				).toEqual([]);
				const two = yield* fixture.enterFx(4);
				expect(
					new Set([
						global.currentSpace,
						one.currentSpace,
						two.currentSpace,
					]).size,
				).toBe(3);
				expect(two.spaces.filter(({ creatingDef }) => creatingDef === U.room)).toEqual([
					{
						id: global.currentSpace,
						ownerId: 0,
						creatingDef: U.room,
						activeDef: U.room,
					},
					{
						id: one.currentSpace,
						ownerId: 2,
						creatingDef: U.room,
						activeDef: U.room,
					},
					{
						id: two.currentSpace,
						ownerId: 4,
						creatingDef: U.room,
						activeDef: U.room,
					},
				]);
				const saved = yield* fixture.checkpointFx;
				const restored = yield* createInventoryExecutionFx(config, saved);
				expect(yield* restored.checkpointFx).toEqual(saved);
				const loaded = yield* restored.enterFx(4);
				expect(loaded.currentSpace).toBe(two.currentSpace);
				expect(loaded.spaces).toEqual(two.spaces);
				expect(
					loaded.items.map(({ id, revision }) => [
						id,
						revision,
					]),
				).toEqual(
					two.items.map(({ id, revision }) => [
						id,
						revision,
					]),
				);
			}),
		),
	);
});
