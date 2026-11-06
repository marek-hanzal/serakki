import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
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
	inputFn,
	itemFn,
	jobFn,
	malformedCaseFn,
	ownerDefinition,
	query,
	runQueryFn,
	runtimeFn,
} from "./queryFx.snapshot.test/fixture";

describe("physical query snapshot ownership", () => {
	it("bounds repeated item/job scans while candidates share one held ancestry", () => {
		let itemReads = 0;
		let jobReads = 0;
		const noiseItems = Array.from(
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
		const noiseJobs = Array.from(
			{
				length: 8,
			},
			(_, index) => ({
				...jobFn(`unused:${index}`, "root"),
				get id() {
					jobReads += 1;
					return `unused:${index}`;
				},
			}),
		);
		const children = Array.from(
			{
				length: 8,
			},
			(_, index) => itemFn(`child:${index}`, inputFn("shared")),
		);
		const shared = itemFn(
			"shared",
			{
				scope: "reserved",
				jobId: "held-job",
				inputIndex: 0,
			},
			ownerDefinition,
		);
		// Interleaved direct/held entries retain array order, including duplicate IDs.
		const direct = itemFn(children[0].id, boardFn(1));
		const expected = [
			...children.slice(0, 4),
			direct,
			...children.slice(4),
		];
		const runtime = runtimeFn(
			[
				...noiseItems,
				...expected,
				shared,
				itemFn("root", boardFn(1), ownerDefinition),
			],
			[
				...noiseJobs,
				jobFn("held-job", "root"),
			],
		);
		const prepared = Effect.runSync(createItemQueryCandidatesFx(runtime));
		const reader = Effect.runSync(createItemPhysicalContextReaderFx(runtime));
		for (let repeat = 0; repeat < 4; repeat += 1) {
			const selected = runQueryFn(runtime, "physical", "close", prepared, reader);
			expect(selected).toHaveLength(expected.length);
			expected.forEach((child, index) => expect(selected[index]).toBe(child));
		}
		expect(itemReads).toBeLessThanOrEqual(noiseItems.length * 3);
		expect(jobReads).toBeLessThanOrEqual(noiseJobs.length * 3);
		const countMatches = Effect.runSync(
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
		);
		expect(countMatches).toBe(true);
	});

	it("refreshes Space candidates and ancestry on the next exact snapshot despite unchanged revisions", () => {
		const child = itemFn("child", inputFn("container"));
		const container = itemFn("container", inputFn("root"), ownerDefinition);
		const nearRoot = itemFn("root", boardFn(1), ownerDefinition);
		const direct = itemFn("direct", boardFn(1));
		const farRoot = {
			...nearRoot,
			location: boardFn(3),
		};
		const near = runtimeFn([
			child,
			container,
			nearRoot,
			direct,
		]);
		const far = runtimeFn([
			child,
			container,
			farRoot,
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
		const redirected = runtimeFn([
			child,
			{
				...container,
				location: inputFn("replacement"),
			},
			farRoot,
			itemFn("replacement", boardFn(1), ownerDefinition),
		]);
		Effect.runSync(
			Effect.gen(function* () {
				const index = yield* createRuntimeItemIndexFx();
				yield* Effect.gen(function* () {
					const prepared = yield* createItemQueryCandidatesFx(near);
					const physical = yield* createItemPhysicalContextReaderFx(near);
					const readFx = (runtime: RuntimeSchema.Type, preparation = prepared) =>
						queryFx({
							origin: boardFn(),
							candidates: "physical",
							query: {
								...query,
								distance: "close",
							},
						}).pipe(
							Effect.provideService(ItemQueryCandidatesFx, preparation),
							Effect.provideService(ItemPhysicalContextFx, physical),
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
						container,
						nearRoot,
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
					expect(yield* readFx(redirected)).toEqual([
						child,
					]);
					// Re-read the old index, not the original preparation's cached Item values.
					const freshNear = yield* createItemQueryCandidatesFx(near);
					expect(yield* readFx(near, freshNear)).toEqual([
						child,
						direct,
					]);
				}).pipe(Effect.provideService(RuntimeItemIndexFx, index));
			}),
		);
	});

	it("filters nonmatching definitions and non-Board candidates before malformed ancestry", () => {
		const hit = itemFn("valid-hit");
		const excluded = itemFn("excluded", inputFn("absent"), ownerDefinition);
		const held = itemFn("held", inputFn("absent"));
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
		expect(
			runQueryFn(
				runtimeFn([
					hit,
					held,
				]),
				"board",
			),
		).toEqual([
			hit,
		]);
	});

	it.each([
		"missing-owner",
		"missing-job",
		"cycle",
	] as const)("still rejects late selected %s ancestry after a valid hit", (kind) => {
		const { runtime, error } = malformedCaseFn(kind);
		const prepared = Effect.runSync(createItemQueryCandidatesFx(runtime));
		const physical = Effect.runSync(createItemPhysicalContextReaderFx(runtime));
		const index = Effect.runSync(createRuntimeItemIndexFx());
		index.readPopulationFn(runtime.items);
		const range = {
			runtime,
			origin: boardFn(),
			min: 1,
		};
		const effects: readonly Effect.Effect<unknown, never, RuntimeFx>[] = [
			queryFx({
				origin: boardFn(),
				candidates: "physical",
				query: {
					...query,
					distance: "spaces",
				},
			}),
			queryFx({
				origin: boardFn(),
				candidates: "physical",
				query,
			}),
			matchesItemQueryRangeFx({
				...range,
				query,
			}),
			matchesItemQueryRangeFx({
				...range,
				query: {
					...query,
					distance: "spaces",
				},
			}).pipe(Effect.provideService(RuntimeItemIndexFx, index)),
		];
		for (const effect of effects) {
			const exit = Effect.runSync(
				Effect.exit(effect).pipe(
					Effect.provideService(ItemQueryCandidatesFx, prepared),
					Effect.provideService(ItemPhysicalContextFx, physical),
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtime),
					}),
				),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(Cause.hasDies(exit.cause)).toBe(true);
				expect(Cause.squash(exit.cause)).toMatchObject(error);
			}
		}
	});
});
