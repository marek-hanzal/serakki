import { it as effectIt } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { removeInventoryItemFx } from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import {
	prepareReturningInventoryMaterialFx,
	returningInventoryConfigFn,
	returningInventoryStateFn,
} from "./Inventory.returningDelivery.test/fixture";

it.each([
	"remove",
	"expire",
] as const)(
	"preserves independent Board identity and nested Inventory when a remote room is destroyed by %s",
	(mode) => {
		const state = returningInventoryStateFn();
		if (mode === "expire")
			state.items[0]!.schedule = {
				phase: {
					remainingMs: 100,
					pulseSequence: 0,
				},
			};
		Effect.runSync(
			Effect.gen(function* () {
				const before = yield* prepareReturningInventoryMaterialFx;
				if (mode === "expire")
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 100,
					});
				else yield* removeInventoryItemFx("first");
				const after = yield* readRuntimeFx();
				for (const id of [
					"material",
					"child",
					"room-content",
					"nested-content",
				])
					expect(after.items.find((item) => item.id === id)).toBe(
						before.items.find((item) => item.id === id),
					);
				expect(after.items.some(({ id }) => id === "first" || id === "producer")).toBe(
					false,
				);
				expect(after.defaultProductionByOwnerItemId).toEqual({
					material: "hold",
				});
				expect(after.spaceUidByInstance).toEqual({
					[readSpaceInstanceIdFn({
						spaceUid: "home",
					})]: "home",
					[readSpaceInstanceIdFn({
						spaceUid: "room",
						ownerItemId: "material",
					})]: "room",
					[readSpaceInstanceIdFn({
						spaceUid: "room",
						ownerItemId: "child",
					})]: "room",
				});
				const stateAfter = fromRuntimeFn({
					runtime: after,
				});
				expect(
					fromRuntimeFn({
						runtime: yield* fromStateFx({
							state: stateAfter,
						}),
					}),
				).toEqual(stateAfter);
			}).pipe(
				useGameFx({
					config: returningInventoryConfigFn(mode === "expire"),
					state,
				}),
			),
		);
	},
);

it("destroys a Board root inside a nested room and its own Inventory tree without settlement", () => {
	const state = returningInventoryStateFn();
	const firstRoom = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "first",
	});
	const nestedRoom = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "room-owner",
	});
	state.items[0]!.inventories = {
		room: firstRoom,
	};
	state.spaceUidByInstance[firstRoom] = "room";
	state.spaceUidByInstance[nestedRoom] = "room";
	state.items.push({
		id: "room-owner",
		itemUid: "token",
		inventories: {
			room: nestedRoom,
		},
		location: {
			scope: "board",
			space: firstRoom,
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	state.items[2]!.location = {
		scope: "board",
		space: nestedRoom,
		position: {
			x: 1,
			y: 0,
		},
	};
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const after = yield* removeInventoryItemFx("first");
			expect(after.items.map(({ id }) => id)).toEqual([
				"producer",
			]);
			expect(after.spaceUidByInstance).toEqual({
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			});
			expect(after.defaultProductionByOwnerItemId).toEqual({});
			expect(after.jobs).toEqual([]);
			expect(after.jobQueue).toEqual([]);
			expect((yield* (yield* CommittedTransitionsFx).read).events).toContainEqual({
				type: "item:removed",
				snapshot: before.items.find(({ id }) => id === "material"),
			});
		}).pipe(
			useGameFx({
				config: returningInventoryConfigFn(),
				state,
			}),
		),
	);
});

effectIt.effect(
	"keeps a real session running when Tick destroys a remote Inventory while independent Board owners survive",
	() =>
		Effect.gen(function* () {
			const state = returningInventoryStateFn();
			state.items[0]!.schedule = {
				phase: {
					remainingMs: 100,
					pulseSequence: 0,
				},
			};
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(returningInventoryConfigFn(true)),
				state,
				tickIntervalMs: 100,
			});
			try {
				yield* session.runFx(prepareReturningInventoryMaterialFx);
				yield* TestClock.adjust(100);
				expect(session.getFatalErrorFn()).toBeNull();
				expect(
					session.getSnapshotFn().items.find(({ id }) => id === "material")?.location,
				).toEqual(state.items[2]!.location);
				expect(session.getSnapshotFn().items.some(({ id }) => id === "first")).toBe(false);
			} finally {
				yield* session.disposeWithoutSaveFx;
			}
		}),
);
