import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { queryFx } from "~/item-query/fx/queryFx";
import {
	boardFn,
	inputFn,
	itemFn,
	jobFn,
	ownerDefinition,
	query,
	runtimeFn,
} from "./queryFx.snapshot.test/fixture";

it("counts each live identity across world, Inventory and held locations without depending on the viewed Space", () => {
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
		itemFn("buffered", inputFn("owner")),
		itemFn("reserved", {
			scope: "reserved",
			jobId: "job",
			inputIndex: 0,
		}),
		itemFn("consumed", {
			scope: "job",
			jobId: "job",
			inputIndex: 0,
		}),
		itemFn("nested", inputFn("reserved")),
		itemFn("delivery", {
			scope: "delivery",
			phase: "returning",
			generation: 0,
			origin: remote,
			returnFrom: inventory,
			remainingDurationMs: 100,
		}),
		itemFn("terminal", {
			scope: "terminal",
			origin: remote,
		}),
	];
	const snapshot = {
		...runtimeFn(
			[
				...selected,
				itemFn("owner", inventory, ownerDefinition),
				{
					...itemFn("container", boardFn(), ownerDefinition),
					inventories: {
						room: inventory.space,
					},
				},
			],
			[
				jobFn("job", "owner"),
			],
		),
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "room-99",
		}),
		spaceUidByInstance: {
			[boardFn().space]: "home",
			[remote.space]: "room-8",
			[inventory.space]: "room",
			[readSpaceInstanceIdFn({
				spaceUid: "room-99",
			})]: "room-99",
		},
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const spacesQuery = {
				...query,
				distance: "spaces",
			} as const;
			const items = yield* queryFx({
				origin: boardFn(),
				candidates: "physical",
				query: spacesQuery,
			});
			return items;
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(snapshot),
			}),
		),
	);
	expect(result).toHaveLength(selected.length);
	selected.forEach((item, index) => expect(result[index]).toBe(item));
});
