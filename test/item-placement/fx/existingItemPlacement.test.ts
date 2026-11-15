import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import {
	PlacementTestUids as U,
	placementTestConfig,
} from "~test/item-placement/support/placementTestConfig";
const boardFn = (x: number, y: number, space: number) => ({
	space,
	position: {
		x,
		y,
	},
});
const sourceConfig = {
	...placementTestConfig,
	spaces: placementTestConfig.spaces.map((space) => ({
		...space,
		width: 3,
		height: 3,
	})),
};
const config = prepareGameConfigFn(sourceConfig);
const fixtureFx = Effect.gen(function* () {
	const allocator = yield* makeRuntimeIdAllocatorFx();
	const home = yield* allocator.issue;
	const remote = yield* allocator.issue;
	const itemFx = (uid: number, location: RuntimeItemSchema.Type["location"]) =>
		Effect.gen(function* () {
			const definition = config.itemById.get(uid)!;
			return yield* createRuntimeItemFx({
				id: yield* allocator.issue,
				item:
					uid === U.log
						? {
								...definition,
								production: {
									lines: [],
								},
							}
						: definition,
				location,
			});
		}).pipe(Effect.provideService(RuntimeIdAllocatorFx, allocator));
	const owner = yield* itemFx(U.origin, boardFn(1, 1, home));
	const source = yield* itemFx(U.log, boardFn(0, 1, home));
	const inventory = yield* allocator.issue;
	const other = yield* itemFx(U.log, boardFn(2, 1, home));
	const child = yield* itemFx(U.permit, boardFn(0, 0, inventory));
	const occupant = yield* itemFx(U.permit, boardFn(1, 0, home));
	const otherSpace = yield* itemFx(U.blocker, boardFn(0, 1, remote));
	const runtime = {
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		entrySeen: false,
		time: 720,
		currentSpace: remote,
		spaces: [
			{
				id: home,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
			{
				id: remote,
				ownerId: 0,
				creatingDef: U.room7,
				activeDef: U.room7,
			},
			{
				id: inventory,
				ownerId: source.id,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		jobs: [],
		items: [
			owner,
			source,
			other,
			child,
			occupant,
			otherSpace,
		],
	} satisfies RuntimeSchema.Type;
	return {
		allocator,
		home,
		remote,
		inventory,
		owner,
		source,
		other,
		runtime,
		itemFx,
	};
});
it("relocates Board identities in draft order without losing passive state or Inventory contents", () => {
	const fixture = Effect.runSync(fixtureFx);
	const { runtime, source, owner, other, home, allocator } = fixture;
	const before = structuredClone(runtime);
	Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const cursor = yield* allocator.readCursor;
			const first = yield* relocateBoardItemFx({
				itemId: source.id,
				origin: boardFn(1, 1, home),
				originItemId: owner.id,
				runtime,
			});
			expect(first.runtime.items[1]).toEqual({
				...source,
				revision: cursor + 1,
				location: boardFn(0, 1, home),
			});
			expect(first.runtime.items[1].counters?.[U.passive]?.value).toBe(7);
			expect(first.events).toEqual([
				{
					type: "item:placed",
					itemId: source.id,
					itemUid: U.log,
					originItemId: owner.id,
					previousLocation: source.location,
					location: boardFn(0, 1, home),
				},
			]);
			expect(first.runtime.items[3]).toBe(runtime.items[3]);
			expect(first.runtime.items[4]).toBe(runtime.items[4]);
			expect(first.runtime.spaces).toBe(runtime.spaces);
			const second = yield* relocateBoardItemFx({
				itemId: other.id,
				origin: boardFn(1, 1, home),
				originItemId: owner.id,
				runtime: first.runtime,
			});
			expect(second.runtime.items[2].location).toEqual(boardFn(2, 1, home));
			expect(second.runtime.items[1]).toBe(first.runtime.items[1]);
			expect(
				(yield* checkRuntimeFx({
					runtime: second.runtime,
				})).issues,
			).toEqual([]);
			expect(yield* allocator.readCursor).toBe(cursor + 2);
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeIdAllocatorFx, allocator),
		),
	);
	expect(runtime).toEqual(before);
});
it("rejects a full enabled-cell destination without allocating revisions", () => {
	const fixture = Effect.runSync(fixtureFx);
	const { runtime, remote, source, owner, allocator } = fixture;
	runtime.items = runtime.items.filter((item) => item.location.space !== remote);
	Effect.runSync(
		Effect.gen(function* () {
			for (let y = 0; y < 3; y++)
				for (let x = 0; x < 3; x++) {
					if (x === 2 && y === 2) continue;
					runtime.items.push(yield* fixture.itemFx(U.blocker, boardFn(x, y, remote)));
				}
			const before = structuredClone(runtime);
			const cursor = yield* allocator.readCursor;
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const result = yield* Effect.result(
				relocateBoardItemFx({
					itemId: source.id,
					origin: boardFn(9, 9, remote),
					originItemId: owner.id,
					runtime,
				}),
			);
			expect(result._tag).toBe("Failure");
			if (result._tag === "Failure")
				expect({
					...result.failure,
				}).toEqual({
					_tag: "PlacementUnavailableError",
					reason: "board:full",
				});
			expect(yield* allocator.readCursor).toBe(cursor);
			expect(runtime).toEqual(before);
		}).pipe(
			Effect.provideService(
				GameConfigFx,
				prepareGameConfigFn({
					...sourceConfig,
					spaces: sourceConfig.spaces.map((space) =>
						space.uid === U.room7
							? {
									...space,
									mask: [
										{
											x: 2,
											y: 2,
										},
									],
								}
							: space,
					),
				}),
			),
			Effect.provideService(RuntimeIdAllocatorFx, allocator),
		),
	);
});
