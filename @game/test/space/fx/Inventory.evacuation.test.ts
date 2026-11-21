import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it.effect(
	"coalesces simultaneous owner destruction and lets a later explicit destination win over evacuation",
	() =>
		Effect.gen(function* () {
			const config = inventoryTestConfigFn();
			config.items[U.warehouse]!.interactions = [
				{
					uid: 301,
					on: "apply",
					selector: {
						type: "any",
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
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: U.initial,
								},
							},
						],
					},
				},
			];
			const fixture = yield* createInventoryExecutionFx(config);
			yield* fixture.enterFx(4);
			const viewed = yield* fixture.enterFx(2);
			yield* fixture.interactFx(2, 4);
			const after = yield* fixture.stateFx;
			const destination = after.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.initial,
			)!;
			expect(after.currentSpace).toBe(destination.id);
			expect(after.spaces).toEqual([
				inventoryCheckpointFn().state.spaces[0],
				destination,
			]);
			expect(yield* fixture.navigationFx).toEqual([
				{
					type: "current-space:changed",
					previousSpace: viewed.currentSpace,
					currentSpace: destination.id,
					destroyedSpaceUid: U.room,
				},
			]);
		}),
);
it.effect(
	"does not call an explicit departure followed by offscreen destruction an evacuation",
	() =>
		Effect.gen(function* () {
			const config = inventoryTestConfigFn();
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
								spaceUid: U.initial,
							},
						},
						{
							type: "remove",
						},
					],
				},
			});
			const fixture = yield* createInventoryExecutionFx(config);
			const viewed = yield* fixture.enterFx(2);
			const after = yield* fixture.completeLineFx(2, 301);
			const destination = after.spaces.find(({ creatingDef }) => creatingDef === U.initial)!;
			expect(after.currentSpace).toBe(destination.id);
			expect(after.spaces.some(({ id }) => id === viewed.currentSpace)).toBe(false);
			expect(yield* fixture.navigationFx).toEqual([
				{
					type: "current-space:changed",
					previousSpace: viewed.currentSpace,
					currentSpace: destination.id,
				},
			]);
		}),
);
it.effect(
	"rolls back evacuation, destroyed rooms and their facts when a later output cannot fit",
	() =>
		Effect.gen(function* () {
			const config = inventoryTestConfigFn();
			const line = config.items[U.warehouse]!.production!.lines[0]!;
			config.items[U.warehouse]!.production!.lines.push({
				...line,
				uid: 301,
				outcome: {
					type: "sequence",
					outcome: [
						{
							type: "remove",
						},
						{
							type: "item",
							subject: "item",
							itemUid: U.token,
							quantity: {
								min: 99,
								max: 99,
							},
							placement: "drop",
						},
					],
				},
			});
			const fixture = yield* createInventoryExecutionFx(config);
			yield* fixture.enterFx(2);
			yield* fixture.startFx(2, 301);
			const before = yield* fixture.checkpointFx;
			yield* fixture.advanceFx(1);
			const after = yield* fixture.checkpointFx;
			expect(after.state.items).toEqual(before.state.items);
			expect(after.state.spaces).toEqual(before.state.spaces);
			expect(after.state.currentSpace).toBe(before.state.currentSpace);
			expect(after.state.previousSpace).toBe(before.state.previousSpace);
			expect(after.state.jobs).toEqual(before.state.jobs);
			expect(after.random).toEqual(before.random);
			expect(yield* fixture.navigationFx).toEqual([]);
		}),
);
