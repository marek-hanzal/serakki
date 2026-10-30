import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveSpaceDropOriginFx } from "~/item-placement/fx/resolveSpaceDropOriginFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";

it.each([
	0,
	0.99,
])("chooses among present exact return portals before Previous portals (random %s)", (random) => {
	const config = createMergeTestConfig({
		rule: {
			action: "space",
			space: {
				type: "space",
				spaceUid: "home",
			},
			effect: "keep",
		},
	});
	config.items.target.merge = [
		{
			action: "space",
			space: "previous",
			effect: "keep",
		},
	];
	config.items.blocker.merge = [
		{
			action: "space",
			space: {
				type: "space",
				spaceUid: "room-9",
			},
			effect: "keep",
		},
		{
			action: "space",
			space: {
				type: "space",
				spaceUid: "home",
			},
			effect: "keep",
		},
	];
	const origin = Effect.runSync(
		Effect.gen(function* () {
			for (const [id, itemUid, x, space] of [
				[
					"first",
					"source",
					0,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				],
				[
					"second",
					"source",
					3,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				],
				[
					"previous",
					"target",
					1,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				],
				[
					"shadowed",
					"blocker",
					2,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				],
				[
					"other-board",
					"source",
					1,
					readSpaceInstanceIdFn({
						spaceUid: "room-9",
					}),
				],
			] as const)
				yield* spawnItemFx({
					id,
					itemUid,
					location: {
						scope: "board",
						space,
						position: {
							x,
							y: 0,
						},
					},
				});
			return yield* resolveSpaceDropOriginFx({
				fromSpace: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
				runtime: yield* readRuntimeFx(),
			});
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					random,
				]),
			),
		),
	);
	expect(origin).toEqual({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
		position: {
			x: random === 0 ? 0 : 3,
			y: 0,
		},
	});
});

it("recognizes an already bound Inventory return without allocating a new room", () => {
	const config = createMergeTestConfig({
		rule: {
			action: "space",
			space: {
				type: "inventory",
				spaceUid: "room",
			},
			effect: "keep",
		},
	});
	config.spaces = [
		...config.spaces.filter(
			(space) =>
				![
					"room",
				].includes(space.uid),
		),
		{
			atmosphereUid: "atmosphere:default",
			uid: "room",
			mask: [],
			title: "Room",
			width: 2,
			height: 1,
			board: [],
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "return",
				itemUid: "source",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			const before = yield* readRuntimeFx();
			const inventory = yield* resolveSpaceInstanceFx({
				ownerItemId: "return",
				spaceUid: "room",
				runtime: before,
			});
			if (inventory === undefined) throw new Error("Expected live Inventory owner");
			const { runtime, space } = inventory;
			const origin = yield* resolveSpaceDropOriginFx({
				fromSpace: space,
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
				runtime,
			});
			const unbound = yield* resolveSpaceDropOriginFx({
				fromSpace: space,
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
				runtime: before,
			});
			return {
				origin,
				unbound,
				runtime,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.origin.position).toEqual({
		x: 0,
		y: 0,
	});
	expect(result.unbound.position).toEqual({
		x: 2,
		y: 1,
	});
	expect(result.runtime.items[0].inventories).toEqual({
		room: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "return",
		}),
	});
	expect(result.runtime.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
		[readSpaceInstanceIdFn({
			spaceUid: "room-7",
		})]: "room-7",
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "return",
		})]: "room",
	});
});
