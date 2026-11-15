import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { matchesItemQueryRangeFx } from "~/item-query/fx/matchesItemQueryRangeFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import {
	boardFn,
	itemFn,
	ownerDefinition,
	query,
	runQueryFn,
	runtimeFn,
	QueryRuntimeIds,
	QueryTestUids,
} from "./queryFx.snapshot.test/fixture";

it("preserves every matching Board occurrence and its order across repeated snapshot reads", () => {
	const noise = [
		itemFn(1001, boardFn(), ownerDefinition),
		itemFn(1002, boardFn(), ownerDefinition),
	];
	const expected = [
		itemFn(1003, boardFn(1)),
		itemFn(1004, boardFn(1)),
	];
	expected.splice(1, 0, itemFn(expected[0].id, boardFn(1)));
	const runtime = runtimeFn([
		...noise,
		...expected,
	]);
	const prepared = Effect.runSync(createItemQueryCandidatesFx(runtime));
	const direct = queryFx({
		origin: boardFn(),
		query: {
			...query,
			distance: "close",
		},
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	const index = Effect.runSync(createRuntimeItemIndexFx());
	for (const selected of [
		runQueryFn(runtime, "close", prepared),
		runQueryFn(runtime, "close", prepared),
		Effect.runSync(direct),
		Effect.runSync(direct.pipe(Effect.provideService(RuntimeItemIndexFx, index))),
	]) {
		expect(selected).toHaveLength(expected.length);
		expected.forEach((item, ordinal) => expect(selected[ordinal]).toBe(item));
	}
	expect(
		Effect.runSync(
			Effect.gen(function* () {
				const index = yield* createRuntimeItemIndexFx();
				return yield* matchesItemQueryRangeFx({
					origin: boardFn(),
					query: {
						...query,
						distance: "close",
					},
					min: expected.length,
					max: expected.length,
					runtime,
				}).pipe(Effect.provideService(RuntimeItemIndexFx, index));
			}),
		),
	).toBe(true);
});

it("refreshes Space candidates on each exact snapshot despite unchanged revisions and preserves old snapshots", () => {
	const child = itemFn(1003, boardFn(1));
	const direct = itemFn(1004, boardFn(1));
	const near = runtimeFn([
		child,
		direct,
	]);
	const far = runtimeFn([
		{
			...child,
			location: boardFn(3),
		},
		{
			...direct,
			location: {
				...boardFn(1),
				space: QueryRuntimeIds.other,
			},
		},
	]);
	far.spaces.push({
		id: QueryRuntimeIds.other,
		ownerId: 0,
		creatingDef: QueryTestUids.other,
		activeDef: QueryTestUids.other,
	});
	Effect.runSync(
		Effect.gen(function* () {
			const index = yield* createRuntimeItemIndexFx();
			yield* Effect.gen(function* () {
				const prepared = yield* createItemQueryCandidatesFx(near);
				const readFx = (runtime: RuntimeSchema.Type, preparation = prepared) =>
					queryFx({
						origin: boardFn(),
						query: {
							...query,
							distance: "close",
						},
					}).pipe(
						Effect.provideService(ItemQueryCandidatesFx, preparation),
						Effect.provideService(RuntimeFx, {
							read: Effect.succeed(runtime),
						}),
					);
				expect(yield* readFx(near)).toEqual([
					child,
					direct,
				]);
				const revisedDirect = {
					...direct,
					itemHoldId: 1005,
				};
				const revised = runtimeFn([
					child,
					revisedDirect,
				]);
				index.shareTopologyFn(near.items, revised.items);
				const revisedResult = yield* readFx(revised);
				expect(revisedResult).toEqual([
					child,
					revisedDirect,
				]);
				expect(revisedResult[1]).toBe(revisedDirect);
				expect(yield* readFx(far)).toEqual([]);
				const freshNear = yield* createItemQueryCandidatesFx(near);
				expect(yield* readFx(near, freshNear)).toEqual([
					child,
					direct,
				]);
			}).pipe(Effect.provideService(RuntimeItemIndexFx, index));
		}),
	);
});
