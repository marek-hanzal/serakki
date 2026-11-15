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
	QueryRuntimeIds as R,
	QueryTestUids as U,
} from "./queryFx.snapshot.test/fixture";

it("counts each live identity across world and Inventory Boards independently of the viewed Space", () => {
	const remote = {
		...boardFn(),
		space: R.away,
	};
	const inventory = {
		...boardFn(),
		space: R.other,
	};
	const selected = [
		itemFn(11),
		itemFn(12, remote),
		itemFn(13, inventory),
	];
	const snapshot = {
		...runtimeFn([
			...selected,
			itemFn(14, boardFn(), ownerDefinition),
		]),
		currentSpace: remote.space,
		spaces: [
			{
				id: R.home,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
			{
				id: R.away,
				ownerId: 0,
				creatingDef: U.away,
				activeDef: U.away,
			},
			{
				id: R.other,
				ownerId: 14,
				creatingDef: U.other,
				activeDef: U.other,
			},
		],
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
			701,
			702,
		],
	};
	const peer = {
		...ownerDefinition,
		groups: [
			701,
		],
	};
	const inventory = {
		...boardFn(),
		space: R.other,
	};
	const snapshot = runtimeFn([
		itemFn(15, boardFn(1), peer),
		itemFn(16, inventory, member),
		itemFn(17, boardFn(2), member),
		itemFn(18, boardFn(3)),
	]);
	const selected = Effect.runSync(
		Effect.gen(function* () {
			const selector = {
				type: "group",
				groupUid: 701,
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
		15,
		16,
		17,
	]);
	expect(selected.local.map(({ id }) => id)).toEqual([
		15,
		17,
	]);
	expect(selected.all).toEqual(snapshot.items);
});
