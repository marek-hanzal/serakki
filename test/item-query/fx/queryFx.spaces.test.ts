import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { queryFx } from "~/item-query/fx/queryFx";
import {
	boardFn,
	itemFn,
	ownerDefinition,
	query,
	runtimeFn,
	water,
} from "./queryFx.snapshot.test/fixture";

it("counts each live identity across world and Inventory Boards independently of the viewed Space", () => {
	const remote = {
		...boardFn(),
		space: readSpaceInstanceIdFn({
			spaceUid: "room-8",
		}),
	};
	const inventory = {
		...boardFn(),
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "container",
		}),
	};
	const selected = [
		itemFn("self"),
		itemFn("world", remote),
		itemFn("inventory", inventory),
	];
	const snapshot = {
		...runtimeFn([
			...selected,
			{
				...itemFn("container", boardFn(), ownerDefinition),
				inventories: {
					room: inventory.space,
				},
			},
		]),
		currentSpace: remote.space,
		spaceUidByInstance: {
			[boardFn().space]: "home",
			[remote.space]: "room-8",
			[inventory.space]: "room",
		},
	};
	const result = Effect.runSync(
		queryFx({
			origin: boardFn(),
			query: {
				...query,
				distance: "spaces",
			},
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(snapshot),
			}),
		),
	);
	expect(result).toHaveLength(selected.length);
	selected.forEach((item, ordinal) => expect(result[ordinal]).toBe(item));
});

it("counts group members once across separate Inventory and global Boards", () => {
	const member = {
		...water,
		groups: [
			"Stock",
			"Other",
		],
	};
	const peer = {
		...ownerDefinition,
		groups: [
			"Stock",
		],
	};
	const inventory = {
		...boardFn(),
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "container",
		}),
	};
	const snapshot = runtimeFn([
		itemFn("top", boardFn(1), peer),
		itemFn("room-member", inventory, member),
		itemFn("board-member", boardFn(2), member),
		itemFn("outsider", boardFn(3)),
	]);
	const selected = Effect.runSync(
		Effect.gen(function* () {
			const selector = {
				type: "group",
				groupUid: "Stock",
			} as const;
			return {
				all: yield* queryFx({
					origin: boardFn(),
					query: {
						selector: {
							type: "any",
						},
						distance: "spaces",
					},
				}),
				world: yield* queryFx({
					origin: boardFn(),
					query: {
						selector,
						distance: "spaces",
					},
				}),
				local: yield* queryFx({
					origin: boardFn(),
					query: {
						selector,
						distance: "any",
					},
				}),
			};
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(snapshot),
			}),
		),
	);
	expect(selected.world.map(({ id }) => id)).toEqual([
		"top",
		"room-member",
		"board-member",
	]);
	expect(selected.local.map(({ id }) => id)).toEqual([
		"top",
		"board-member",
	]);
	expect(selected.all).toEqual(snapshot.items);
});
