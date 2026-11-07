import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { placementTestConfig } from "~test/item-placement/support/placementTestConfig";

const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const remote = readSpaceInstanceIdFn({
	spaceUid: "room-7",
});
const inventory = readSpaceInstanceIdFn({
	spaceUid: "home",
	ownerItemId: "source",
});
const boardFn = (x: number, y: number, space = home) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y,
	},
});
const config = prepareGameConfigFn({
	...placementTestConfig,
	spaces: placementTestConfig.spaces.map((space) => ({
		...space,
		width: 3,
		height: 3,
	})),
});
const fixtureFn = (): RuntimeSchema.Type => {
	const itemFn = (
		id: string,
		uid: string,
		location: RuntimeItemSchema.Type["location"],
	): RuntimeItemSchema.Type => ({
		id,
		item:
			uid === "log"
				? {
						...config.itemById.get(uid)!,
						production: {
							maxQueueSize: 1,
							lines: [],
						},
					}
				: config.itemById.get(uid)!,
		revision: `revision:${id}`,
		location,
	});
	return {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: remote,
		spaceUidByInstance: {
			[home]: "home",
			[remote]: "room-7",
			[inventory]: "home",
		},
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {
			source: null,
		},
		items: [
			itemFn("owner", "origin", boardFn(1, 1)),
			{
				...itemFn("source", "log", boardFn(0, 1)),
				interactionSequence: 7,
				inventories: {
					home: inventory,
				},
			},
			itemFn("other", "log", boardFn(2, 1)),
			itemFn("child", "permit", boardFn(0, 0, inventory)),
			itemFn("occupant", "permit", boardFn(1, 0)),
			itemFn("other-space", "blocker", boardFn(0, 1, remote)),
		],
	};
};

it("relocates Board identities in draft order without losing passive state or Inventory contents", () => {
	const runtime = fixtureFn();
	const before = structuredClone(runtime);
	const source = runtime.items[1];
	let revisions = 0;
	Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const first = yield* relocateBoardItemFx({
				itemId: "source",
				origin: boardFn(1, 1),
				originItemId: "owner",
				runtime,
			});
			expect(first.runtime.items[1]).toEqual({
				...source,
				revision: "revision:test-1",
				location: boardFn(0, 1),
			});
			expect(first.events).toEqual([
				{
					type: "item:placed",
					itemId: "source",
					itemUid: "log",
					originItemId: "owner",
					previousLocation: source.location,
					location: boardFn(0, 1),
				},
			]);
			expect(first.runtime.items[3]).toBe(runtime.items[3]);
			expect(first.runtime.items[4]).toBe(runtime.items[4]);
			expect(first.runtime.defaultProductionByOwnerItemId).toBe(
				runtime.defaultProductionByOwnerItemId,
			);
			const second = yield* relocateBoardItemFx({
				itemId: "other",
				origin: boardFn(1, 1),
				originItemId: "owner",
				runtime: first.runtime,
			});
			expect(second.runtime.items[2].location).toEqual(boardFn(2, 1));
			expect(second.runtime.items[1]).toBe(first.runtime.items[1]);
			expect(
				(yield* checkRuntimeFx({
					runtime: second.runtime,
				})).issues,
			).toEqual([]);
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `test-${++revisions}`),
			),
		),
	);
	expect(revisions).toBe(2);
	expect(runtime).toEqual(before);
});

it("rejects a full enabled-cell destination without allocating revisions", () => {
	const runtime = fixtureFn();
	runtime.items = runtime.items.filter((item) => item.location.space !== remote);
	for (let y = 0; y < 3; y += 1)
		for (let x = 0; x < 3; x += 1) {
			if (x === 2 && y === 2) continue;
			runtime.items.push({
				id: `blocker:${x}:${y}`,
				item: config.itemById.get("blocker")!,
				revision: "revision:blocker",
				location: boardFn(x, y, remote),
			});
		}
	const before = structuredClone(runtime);
	let revisions = 0;
	Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const result = yield* Effect.result(
				relocateBoardItemFx({
					itemId: "source",
					origin: boardFn(9, 9, remote),
					originItemId: "owner",
					runtime,
				}),
			);
			expect(result._tag).toBe("Failure");
			if (result._tag === "Failure")
				expect({
					...result.failure,
				}).toEqual({
					_tag: "PlacementUnavailableError",
					itemUid: "log",
					placement: "drop",
					quantity: 1,
					remainingQuantity: 1,
					reason: "board:full",
				});
		}).pipe(
			Effect.provideService(GameConfigFx, {
				...config,
				spaces: config.spaces.map((space) =>
					space.uid === "room-7"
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
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `test-${++revisions}`),
			),
		),
	);
	expect(revisions).toBe(0);
	expect(runtime).toEqual(before);
});
