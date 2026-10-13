import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { queryFx } from "~/item-query/fx/queryFx";
import { whenFx } from "~/production-condition/fx/whenFx";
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
		space: 8,
	};
	const inventory = {
		...boardFn(),
		space: 20000,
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
			],
			[
				jobFn("job", "owner"),
			],
		),
		currentSpace: 99,
	};
	let reads = 0;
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
			for (const when of [
				{
					type: "exists",
					query: spacesQuery,
				},
				{
					type: "count",
					count: selected.length,
					query: spacesQuery,
				},
				{
					type: "range",
					min: selected.length,
					max: selected.length,
					query: spacesQuery,
				},
			] as const)
				expect(
					yield* whenFx({
						origin: inventory,
						when,
					}),
				).toBe(true);
			return items;
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.sync(() => {
					reads += 1;
					return snapshot;
				}),
			}),
		),
	);
	expect(reads).toBe(4);
	expect(result).toHaveLength(selected.length);
	selected.forEach((item, index) => expect(result[index]).toBe(item));
});

it("cannot hide a live item by changing Space or storage and observes actual removal on the next snapshot", () => {
	const owner = itemFn(
		"owner",
		{
			...boardFn(),
			space: 20000,
		},
		ownerDefinition,
	);
	const initial = itemFn("water");
	const snapshots = [
		runtimeFn([
			owner,
			initial,
		]),
		runtimeFn([
			owner,
			{
				...initial,
				location: {
					...boardFn(),
					space: 7,
				},
			},
		]),
		runtimeFn([
			owner,
			{
				...initial,
				location: owner.location,
			},
		]),
		runtimeFn([
			owner,
			{
				...initial,
				location: inputFn(owner.id),
			},
		]),
		runtimeFn([
			owner,
		]),
	];
	const results = snapshots.map((snapshot) =>
		Effect.runSync(
			whenFx({
				origin: boardFn(),
				when: {
					type: "count",
					count: 1,
					query: {
						...query,
						distance: "spaces",
					},
				},
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(snapshot),
				}),
			),
		),
	);
	expect(results).toEqual([
		true,
		true,
		true,
		true,
		false,
	]);
});
