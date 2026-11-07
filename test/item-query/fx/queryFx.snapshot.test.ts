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
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	boardFn,
	itemFn,
	ownerDefinition,
	query,
	runQueryFn,
	runtimeFn,
} from "./queryFx.snapshot.test/fixture";

it("bounds repeated population scans while preserving every matching Board occurrence", () => {
	let itemReads = 0;
	const noise = Array.from(
		{
			length: 8,
		},
		(_, index) => ({
			...itemFn(`noise:${index}`, boardFn(), ownerDefinition),
			get id() {
				itemReads += 1;
				return `noise:${index}`;
			},
		}),
	);
	const expected = Array.from(
		{
			length: 8,
		},
		(_, index) => itemFn(`child:${index}`, boardFn(1)),
	);
	expected.splice(4, 0, itemFn(expected[0].id, boardFn(1)));
	const runtime = runtimeFn([
		...noise,
		...expected,
	]);
	const prepared = Effect.runSync(createItemQueryCandidatesFx(runtime));
	for (let repeat = 0; repeat < 4; repeat += 1) {
		const selected = runQueryFn(runtime, "close", prepared);
		expect(selected).toHaveLength(expected.length);
		expected.forEach((item, ordinal) => expect(selected[ordinal]).toBe(item));
	}
	expect(itemReads).toBeLessThanOrEqual(noise.length * 3);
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
	const child = itemFn("child", boardFn(1));
	const direct = itemFn("direct", boardFn(1));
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
				space: readSpaceInstanceIdFn({
					spaceUid: "other",
				}),
			},
		},
	]);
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
					interactionSequence: 5,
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

it("filters nonmatching definitions without changing the selected identity", () => {
	const hit = itemFn("valid-hit");
	const excluded = itemFn("excluded", boardFn(), ownerDefinition);
	expect(
		runQueryFn(
			runtimeFn([
				hit,
				excluded,
			]),
		),
	).toEqual([
		hit,
	]);
});
