import { it as effectIt } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	inventoryCheckpointFn,
	InventoryTestUids as U,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import {
	prepareReturningInventoryMaterialFx,
	returningInventoryConfigFn,
	returningInventoryStateFn,
	ReturningInventoryTestUids as R,
} from "./Inventory.returningDelivery.test/fixture";

it.each([
	"remove",
	"expire",
] as const)(
	"preserves independent Board identity and nested Inventory when a remote room is destroyed by %s",
	(mode) => {
		const state = returningInventoryStateFn();
		const owner = state.items[0]!;
		const producer = state.items[1]!;
		if (mode === "expire")
			owner.schedule = {
				[R.phase]: {
					remainingMs: 100,
				},
			};
		const checkpoint = inventoryCheckpointFn(state);
		const config = returningInventoryConfigFn(mode === "expire");
		const saved = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* prepareReturningInventoryMaterialFx(owner.id, producer.id);
				if (mode === "expire")
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 100,
					});
				else yield* removeInventoryItemFx(owner.id);
				const after = yield* readRuntimeFx();
				for (const survivor of state.items.slice(2))
					expect(after.items.find((item) => item.id === survivor.id)).toBe(
						before.items.find((item) => item.id === survivor.id),
					);
				expect(after.items.some(({ id }) => id === owner.id || id === producer.id)).toBe(
					false,
				);
				expect(after.spaces).toEqual(state.spaces);
				return readSavableCheckpointFn(yield* (yield* RuntimeStoreFx).readCheckpoint);
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const rehydrated = Effect.runSync(
			Effect.gen(function* () {
				return yield* (yield* RuntimeStoreFx).readCheckpoint;
			}).pipe(
				useGameFx({
					config,
					checkpoint: saved,
				}),
			),
		);
		expect(rehydrated).toEqual(saved);
	},
);

it("destroys a Board root inside a nested room and its own Inventory tree without settlement", () => {
	const state = returningInventoryStateFn();
	const owner = state.items[0]!;
	const producer = state.items[1]!;
	const firstRoom = 16;
	const nestedRoom = 17;
	const roomOwner = {
		id: 18,
		revision: 19,
		itemUid: U.token,
		location: {
			space: firstRoom,
			position: {
				x: 0,
				y: 0,
			},
		},
	};
	state.spaces.push(
		{
			id: firstRoom,
			ownerId: owner.id,
			creatingDef: U.room,
			activeDef: U.room,
		},
		{
			id: nestedRoom,
			ownerId: roomOwner.id,
			creatingDef: U.room,
			activeDef: U.room,
		},
	);
	state.items.push(roomOwner);
	state.items[2]!.location = {
		space: nestedRoom,
		position: {
			x: 1,
			y: 0,
		},
	};
	const checkpoint = inventoryCheckpointFn(state);
	Effect.runSync(
		Effect.gen(function* () {
			const after = yield* removeInventoryItemFx(owner.id);
			expect(after.items.map(({ id }) => id)).toEqual([
				producer.id,
			]);
			expect(after.spaces).toEqual([
				state.spaces[0],
			]);
		}).pipe(
			useGameFx({
				config: returningInventoryConfigFn(),
				checkpoint,
			}),
		),
	);
});

effectIt.effect(
	"keeps a real session running when Tick destroys a remote Inventory while independent Board owners survive",
	() =>
		Effect.gen(function* () {
			const state = returningInventoryStateFn();
			const owner = state.items[0]!;
			const producer = state.items[1]!;
			const material = state.items[2]!;
			owner.schedule = {
				[R.phase]: {
					remainingMs: 100,
				},
			};
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(returningInventoryConfigFn(true)),
				checkpoint: inventoryCheckpointFn(state),
			});
			try {
				yield* session.runFx(prepareReturningInventoryMaterialFx(owner.id, producer.id));
				yield* TestClock.adjust(100);
				expect(session.getFatalErrorFn()).toBeNull();
				expect(
					session.getSnapshotFn().items.find(({ id }) => id === material.id)?.location,
				).toEqual(material.location);
				expect(session.getSnapshotFn().items.some(({ id }) => id === owner.id)).toBe(false);
			} finally {
				yield* session.disposeWithoutSaveFx;
			}
		}),
);
