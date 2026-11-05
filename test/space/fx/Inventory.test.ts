import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	enterInventoryFx,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const applyInventoryOutcomeFx = (
	config: GameConfigSchema.Type,
	destination?: SpaceDestinationSchema.Type,
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const table = structuredClone(
				config.items.warehouse!.production!.lines[0]!.line.outcome!,
			);
			if (destination !== undefined) {
				const entry = readOutcomeRollsFn(readOutcomeSetsFn(table)[0]!)[0]!.outcome[0]!;
				if (entry.type !== "space") throw new Error("Expected navigation outcome");
				entry.space = destination;
			}
			const outcome = yield* resolveOutcomeTableFx({
				definitions: config.items.warehouse,
				ownerItemId: "first",
				origin: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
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
		const secondSpaceUid = "toString";
		const config = inventoryTestConfigFn();
		config.spaces!.push({
			...structuredClone(config.spaces![0]!),
			uid: secondSpaceUid,
		});
		const firstSet = structuredClone(
			readOutcomeSetsFn(config.items.warehouse!.production!.lines[0]!.line.outcome!)[0]!,
		);
		if (!("weight" in firstSet)) throw new Error("Expected a weighted Inventory alternative.");
		const secondSet = structuredClone(firstSet);
		firstSet.weight = 1;
		secondSet.weight = 1;
		const secondDestination = readOutcomeRollsFn(secondSet)[0]!.outcome[0]!;
		if (secondDestination.type !== "space" || typeof secondDestination.space !== "object")
			throw new Error("Expected an Inventory outcome");
		secondDestination.space.spaceUid = secondSpaceUid;
		config.items.warehouse!.production!.lines[0]!.line.outcome = {
			type: "roll-set",
			sets: [
				firstSet,
				secondSet,
			],
		};
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* applyInventoryOutcomeFx(config);
				const first = yield* readRuntimeFx();
				yield* applyInventoryOutcomeFx(config);
				const second = yield* readRuntimeFx();
				const removed = yield* removeInventoryItemFx("first");
				return {
					first,
					second,
					removed,
				};
			}).pipe(
				useGameFx({
					config,
					state: inventoryStateFn(),
				}),
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.1,
						0.9,
					]),
				),
			),
		);
		const firstSpace = result.first.currentSpace;
		const secondSpace = result.second.currentSpace;
		expect(secondSpace).not.toBe(firstSpace);
		const bindings = Object.fromEntries([
			[
				"room",
				firstSpace,
			],
			[
				secondSpaceUid,
				secondSpace,
			],
		]);
		expect(result.second.items.find((item) => item.id === "first")?.inventories).toEqual(
			bindings,
		);
		const saved = StateSchema.parse(
			fromRuntimeFn({
				runtime: result.second,
			}),
		);
		expect(saved.items.find((item) => item.id === "first")?.inventories).toEqual(bindings);
		expect(result.second.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[firstSpace]: "room",
			[secondSpace]: secondSpaceUid,
		});
		expect(
			result.second.items.filter(
				(item) =>
					item.location.scope === "board" &&
					(item.location.space === firstSpace || item.location.space === secondSpace),
			),
		).toHaveLength(2);
		expect(result.removed.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.removed.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
		expect(
			result.removed.items.some(
				(item) =>
					item.location.scope === "board" &&
					(item.location.space === firstSpace || item.location.space === secondSpace),
			),
		).toBe(false);
	});

	it("rejects a template UID that cannot survive JSON record parsing", () => {
		const config = inventoryTestConfigFn();
		const destination = readOutcomeRollsFn(
			readOutcomeSetsFn(config.items.warehouse!.production!.lines[0]!.line.outcome!)[0]!,
		)[0]!.outcome[0]!;
		if (destination.type !== "space" || typeof destination.space !== "object")
			throw new Error("Expected Inventory outcome");
		destination.space.spaceUid = "__proto__";
		expect(ItemSchema.safeParse(config.items.warehouse).success).toBe(false);
	});

	it("keeps a shared global room and exact owner rooms separate through re-entry and save/load", () => {
		const config = inventoryTestConfigFn();
		config.spaces[0]!.mask = [
			{
				x: 1,
				y: 0,
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				yield* applyInventoryOutcomeFx(config, {
					type: "space",
					spaceUid: "room",
				});
				const global = yield* readRuntimeFx();
				const globalToken = global.items.find(
					(item) =>
						item.location.scope === "board" &&
						item.location.space === global.currentSpace,
				)!;
				yield* removeInventoryItemFx(globalToken.id);
				yield* applyInventoryOutcomeFx(config, {
					type: "space",
					spaceUid: "room",
				});
				const globalReentry = yield* readRuntimeFx();
				const first = yield* enterInventoryFx("first");
				const originalToken = first.items.find(
					(item) =>
						item.location.scope === "board" &&
						item.location.space === first.currentSpace,
				)!;
				yield* removeInventoryItemFx(originalToken.id);
				const repeated = yield* enterInventoryFx("first");
				const second = yield* enterInventoryFx("second");
				return {
					before,
					global,
					globalToken,
					globalReentry,
					first,
					originalToken,
					repeated,
					second,
				};
			}).pipe(
				useGameFx({
					config,
					state: inventoryStateFn(),
				}),
			),
		);
		expect(result.before.items.every((item) => item.inventories === undefined)).toBe(true);
		expect(result.before.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
		expect(result.global.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room",
			}),
		);
		expect(result.globalReentry.currentSpace).toBe(result.global.currentSpace);
		expect(result.globalReentry.items.some((item) => item.id === result.globalToken.id)).toBe(
			false,
		);
		expect(
			result.globalReentry.items.filter(
				(item) =>
					item.location.scope === "board" &&
					item.location.space === result.global.currentSpace,
			),
		).toEqual([]);
		expect(result.first.currentSpace).not.toBe(result.global.currentSpace);
		expect(result.first.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "first",
			}),
		);
		expect(result.first.items.find((item) => item.id === "first")?.inventories?.room).toBe(
			result.first.currentSpace,
		);
		expect(result.repeated.currentSpace).toBe(result.first.currentSpace);
		expect(result.repeated.items.some((item) => item.id === result.originalToken.id)).toBe(
			false,
		);
		expect(
			result.repeated.items.filter(
				(item) =>
					item.location.scope === "board" &&
					item.location.space === result.first.currentSpace,
			),
		).toEqual([]);
		expect(result.second.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "second",
			}),
		);
		for (const space of [
			result.global.currentSpace,
			result.first.currentSpace,
			result.second.currentSpace,
		]) {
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
		}
		const secondToken = result.second.items.find(
			(item) =>
				item.location.scope === "board" &&
				item.location.space === result.second.currentSpace,
		)!;
		expect(secondToken.id).not.toBe(result.originalToken.id);
		const state = StateSchema.parse(
			JSON.parse(
				JSON.stringify(
					fromRuntimeFn({
						runtime: result.second,
					}),
				),
			),
		);
		const loaded = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				const after = yield* enterInventoryFx("second");
				return {
					before,
					after,
				};
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(loaded.before.spaceUidByInstance[result.global.currentSpace]).toBe("room");
		expect(
			loaded.before.items.map((item) => [
				item.id,
				item.inventories,
			]),
		).toEqual(
			result.second.items.map((item) => [
				item.id,
				item.inventories,
			]),
		);
		expect(loaded.after.currentSpace).toBe(result.second.currentSpace);
		expect(loaded.after.items.map((item) => item.id)).toEqual(
			result.second.items.map((item) => item.id),
		);
	});
});
