import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
	enterInventoryFx,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const applyInventoryOutcomeFx = (
	config: GameConfigSchema.Type,
	ownerItemId: number,
	destination?: SpaceDestinationSchema.Type,
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = runtime.items.find(({ id }) => id === ownerItemId);
			if (owner === undefined) throw new Error("Missing Inventory owner");
			const table = structuredClone(
				config.items[U.warehouse]!.production!.lines[0]!.outcome!,
			);
			if (destination !== undefined) {
				const entry = readOutcomeRollsFn(readOutcomeSetsFn(table)[0]!)[0]!.outcome[0]!;
				if (entry.type !== "space") throw new Error("Expected navigation outcome");
				entry.space = destination;
			}
			const outcome = yield* resolveOutcomeTableFx({
				definitions: config.items[U.warehouse],
				ownerItemId,
				subject: owner,
				origin: owner.location,
				outcome: table,
			});
			const applied = yield* applyOutcomeTableFx({
				outcome,
				runtime,
			});
			if (applied.type === "block") return yield* applied.error;
			return [
				undefined,
				applied.runtime,
			] as const;
		}),
	);

describe("Inventory", () => {
	it("keeps two equally weighted template Inventories separate and destroys both with their owner", () => {
		const secondSpaceUid = 28;
		const config = inventoryTestConfigFn();
		config.spaces.push({
			...structuredClone(config.spaces[0]!),
			uid: secondSpaceUid,
		});
		const firstSet = structuredClone(
			readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
		);
		if (!("weight" in firstSet)) throw new Error("Expected a weighted Inventory alternative.");
		const secondSet = structuredClone(firstSet);
		firstSet.weight = 1;
		secondSet.weight = 1;
		const secondDestination = readOutcomeRollsFn(secondSet)[0]!.outcome[0]!;
		if (secondDestination.type !== "space" || typeof secondDestination.space !== "object")
			throw new Error("Expected an Inventory outcome");
		secondDestination.space.spaceUid = secondSpaceUid;
		config.items[U.warehouse]!.production!.lines[0]!.outcome = {
			type: "roll-set",
			sets: [
				firstSet,
				secondSet,
			],
		};
		const checkpoint = inventoryCheckpointFn();
		// The one persisted stream selects opposite halves for these two authored alternatives.
		checkpoint.random = [
			1,
			2,
			2097152,
			4,
		];
		const owner = checkpoint.state.items[0]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* applyInventoryOutcomeFx(config, owner.id);
				const first = yield* readRuntimeFx();
				yield* applyInventoryOutcomeFx(config, owner.id);
				const second = yield* readRuntimeFx();
				const saved = yield* (yield* RuntimeStoreFx).readCheckpoint;
				const removed = yield* removeInventoryItemFx(owner.id);
				return {
					first,
					second,
					saved,
					removed,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const firstSpace = result.first.currentSpace;
		const secondSpace = result.second.currentSpace;
		expect(secondSpace).not.toBe(firstSpace);
		const bindings = [
			{
				id: firstSpace,
				ownerId: owner.id,
				creatingDef: U.room,
				activeDef: U.room,
			},
			{
				id: secondSpace,
				ownerId: owner.id,
				creatingDef: secondSpaceUid,
				activeDef: secondSpaceUid,
			},
		];
		expect(result.second.spaces.filter(({ ownerId }) => ownerId === owner.id)).toEqual(
			bindings,
		);
		const saved = CheckpointSchema.parse(JSON.parse(JSON.stringify(result.saved)));
		expect(saved.state.spaces.filter(({ ownerId }) => ownerId === owner.id)).toEqual(bindings);
		expect(result.second.spaces).toEqual([
			...checkpoint.state.spaces,
			...bindings,
		]);
		expect(
			result.second.items.filter(
				(item) => item.location.space === firstSpace || item.location.space === secondSpace,
			),
		).toHaveLength(2);
		expect(result.removed.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.second.spaces,
				spaceUid: U.home,
			}),
		);
		expect(result.removed.spaces).toEqual(checkpoint.state.spaces);
		expect(
			result.removed.items.some(
				(item) => item.location.space === firstSpace || item.location.space === secondSpace,
			),
		).toBe(false);
	});

	it("rejects a template UID outside the positive authored numeric range", () => {
		const config = inventoryTestConfigFn();
		const destination = readOutcomeRollsFn(
			readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
		)[0]!.outcome[0]!;
		if (destination.type !== "space" || typeof destination.space !== "object")
			throw new Error("Expected Inventory outcome");
		destination.space.spaceUid = 0;
		expect(ItemSchema.safeParse(config.items[U.warehouse]).success).toBe(false);
	});

	it("keeps a shared global room and exact owner rooms separate through re-entry and save/load", () => {
		const config = inventoryTestConfigFn();
		config.spaces[0]!.mask = [
			{
				x: 1,
				y: 0,
			},
		];
		const checkpoint = inventoryCheckpointFn();
		const firstOwner = checkpoint.state.items[0]!;
		const secondOwner = checkpoint.state.items[1]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				yield* applyInventoryOutcomeFx(config, firstOwner.id, {
					type: "space",
					spaceUid: U.room,
				});
				const global = yield* readRuntimeFx();
				const globalToken = global.items.find(
					(item) => item.location.space === global.currentSpace,
				)!;
				yield* removeInventoryItemFx(globalToken.id);
				yield* applyInventoryOutcomeFx(config, firstOwner.id, {
					type: "space",
					spaceUid: U.room,
				});
				const globalReentry = yield* readRuntimeFx();
				const first = yield* enterInventoryFx(firstOwner.id);
				const originalToken = first.items.find(
					(item) => item.location.space === first.currentSpace,
				)!;
				yield* removeInventoryItemFx(originalToken.id);
				const repeated = yield* enterInventoryFx(firstOwner.id);
				const second = yield* enterInventoryFx(secondOwner.id);
				return {
					before,
					global,
					globalToken,
					globalReentry,
					first,
					originalToken,
					repeated,
					second,
					checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		expect(result.before.spaces.every(({ ownerId }) => ownerId === 0)).toBe(true);
		expect(result.before.spaces).toEqual(checkpoint.state.spaces);
		expect(result.global.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.global.spaces,
				spaceUid: U.room,
			}),
		);
		expect(result.globalReentry.currentSpace).toBe(result.global.currentSpace);
		expect(result.globalReentry.items.some((item) => item.id === result.globalToken.id)).toBe(
			false,
		);
		expect(
			result.globalReentry.items.filter(
				(item) => item.location.space === result.global.currentSpace,
			),
		).toEqual([]);
		expect(result.first.currentSpace).not.toBe(result.global.currentSpace);
		expect(result.first.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.first.spaces,
				spaceUid: U.room,
				ownerItemId: firstOwner.id,
			}),
		);
		expect(result.first.spaces.find(({ id }) => id === result.first.currentSpace)).toEqual({
			id: result.first.currentSpace,
			ownerId: firstOwner.id,
			creatingDef: U.room,
			activeDef: U.room,
		});
		expect(result.repeated.currentSpace).toBe(result.first.currentSpace);
		expect(result.repeated.items.some((item) => item.id === result.originalToken.id)).toBe(
			false,
		);
		expect(
			result.repeated.items.filter(
				(item) => item.location.space === result.first.currentSpace,
			),
		).toEqual([]);
		expect(result.second.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.second.spaces,
				spaceUid: U.room,
				ownerItemId: secondOwner.id,
			}),
		);
		for (const space of [
			result.global.currentSpace,
			result.first.currentSpace,
			result.second.currentSpace,
		])
			expect(
				readBoardGeometryFn({
					config: prepareGameConfigFn(config),
					runtime: result.second,
					space,
				}),
			).toMatchObject({
				width: 2,
				height: 1,
				mask: [
					{
						x: 1,
						y: 0,
					},
				],
			});
		const secondToken = result.second.items.find(
			(item) => item.location.space === result.second.currentSpace,
		)!;
		expect(secondToken.id).not.toBe(result.originalToken.id);
		const saved = CheckpointSchema.parse(JSON.parse(JSON.stringify(result.checkpoint)));
		const loaded = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				const beforeCheckpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
				const after = yield* enterInventoryFx(secondOwner.id);
				return {
					before,
					beforeCheckpoint,
					after,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: saved,
				}),
			),
		);
		expect(loaded.beforeCheckpoint).toEqual(saved);
		expect(
			loaded.before.spaces.find(({ id }) => id === result.global.currentSpace)?.activeDef,
		).toBe(U.room);
		expect(loaded.before.spaces).toEqual(result.second.spaces);
		expect(
			loaded.before.items.map((item) => [
				item.id,
				item.revision,
			]),
		).toEqual(
			result.second.items.map((item) => [
				item.id,
				item.revision,
			]),
		);
		expect(loaded.after.currentSpace).toBe(result.second.currentSpace);
		expect(loaded.after.items.map((item) => item.id)).toEqual(
			result.second.items.map((item) => item.id),
		);
	});
});
