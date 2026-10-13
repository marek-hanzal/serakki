import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { queryFx } from "~/item-query/fx/queryFx";
import { whenFx } from "~/production-condition/fx/whenFx";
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
		const runtime = runtimeFn(
			[
				...noiseItems,
				...children,
				shared,
				itemFn("root", boardFn(1), ownerDefinition),
			],
			[
				...noiseJobs,
				jobFn("held-job", "root"),
			],
		);
		const selected = runQueryFn(runtime, "physical", "close");
		expect(selected).toHaveLength(children.length);
		children.forEach((child, index) => expect(selected[index]).toBe(child));
		expect(itemReads).toBeLessThanOrEqual(noiseItems.length * 3);
		expect(jobReads).toBeLessThanOrEqual(noiseJobs.length * 3);
	});

	it("refreshes physical ancestry on the next exact snapshot despite unchanged revisions", () => {
		const child = itemFn("child", inputFn("container"));
		const container = itemFn("container", inputFn("root"), ownerDefinition);
		const nearRoot = itemFn("root", boardFn(1), ownerDefinition);
		const farRoot = {
			...nearRoot,
			location: boardFn(3),
		};
		const near = runtimeFn([
			child,
			container,
			nearRoot,
		]);
		const far = runtimeFn([
			child,
			container,
			farRoot,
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
		expect(runQueryFn(near, "physical", "close")[0]).toBe(child);
		expect(runQueryFn(far, "physical", "close")).toEqual([]);
		expect(runQueryFn(redirected, "physical", "close")[0]).toBe(child);
	});

	it("preserves selected array identity/order and first item/job occurrences", () => {
		const reserved = itemFn("reserved", {
			scope: "reserved",
			jobId: "duplicate-job",
			inputIndex: 0,
		});
		const first = itemFn("duplicate-selected", boardFn(1));
		const buffered = itemFn("buffered", inputFn("duplicate-owner"));
		const second = itemFn("duplicate-selected", boardFn(1));
		const expected = [
			reserved,
			first,
			buffered,
			second,
		];
		const runtime = runtimeFn(
			[
				...expected,
				itemFn("duplicate-owner", boardFn(1), ownerDefinition),
				itemFn("duplicate-owner", boardFn(3), ownerDefinition),
				itemFn("other-owner", boardFn(3), ownerDefinition),
			],
			[
				jobFn("duplicate-job", "duplicate-owner"),
				jobFn("duplicate-job", "other-owner"),
			],
		);
		const selected = runQueryFn(runtime, "physical", "close");
		expect(selected).toHaveLength(expected.length);
		expected.forEach((item, index) => expect(selected[index]).toBe(item));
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
			whenFx({
				origin: boardFn(),
				when: {
					type: "exists",
					query,
				},
			}),
			whenFx({
				origin: boardFn(),
				when: {
					type: "count",
					query,
					count: 1,
				},
			}),
			whenFx({
				origin: boardFn(),
				when: {
					type: "range",
					query,
					min: 1,
					max: 2,
				},
			}),
		];
		for (const effect of effects) {
			const exit = Effect.runSync(
				Effect.exit(effect).pipe(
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
