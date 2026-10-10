import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import {
	resolveJobRunnableFx,
	resolveJobsStepRunnableFx,
} from "~/production-job/fx/resolveJobRunnableFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import {
	board,
	config,
	heldFn,
	itemFn,
	job,
	line,
	liveOwnerFn,
	runBothFn,
	runtimeFn,
	terminal,
} from "./resolveJobRunnableFx.snapshot.test/fixture";

describe("active-job pinned snapshot resolution", () => {
	it.each([
		"job",
		"reserved",
	] as const)("lets expired %s material veto terminal and missing-owner shortcuts", (scope) => {
		const expired = heldFn(scope, {
			schedule: {
				remainingDurationMs: 0,
			},
		});
		for (const owners of [
			[
				itemFn("owner", config.items.forge, terminal),
			],
			[],
		]) {
			expect(
				runBothFn(
					runtimeFn([
						...owners,
						expired,
					]),
				),
			).toEqual([
				false,
				false,
			]);
		}
	});

	it.each([
		"job",
		"reserved",
	] as const)(
		"does not treat %s units depletion or another job's expiry as this job's expiry",
		(scope) => {
			const depleted = heldFn(scope, {
				remainingUnits: 0,
			});
			const unrelated = heldFn(scope, {
				id: "other-material",
				location: {
					scope,
					jobId: "job:other",
					inputIndex: 0,
				},
				schedule: {
					remainingDurationMs: 0,
				},
			});
			expect(
				runBothFn(
					runtimeFn([
						itemFn(),
						depleted,
						unrelated,
					]),
				),
			).toEqual([
				true,
				true,
			]);
		},
	);

	it("keeps admitted terminal jobs runnable without resolving a departed owner's line", () => {
		expect(
			runBothFn(
				runtimeFn([
					itemFn("owner", config.items.forge, terminal),
				]),
				{
					...job,
					lineUid: "missing",
				},
			),
		).toEqual([
			true,
			true,
		]);
	});

	it.each([
		{
			name: "missing owner",
			items: [],
			error: {
				_tag: "ItemNotFoundError",
				itemId: "owner",
			},
		},
		{
			name: "non-Board owner",
			items: [
				heldFn("reserved", {
					id: "owner",
				}),
			],
			error: {
				_tag: "ItemNotOnBoardError",
				itemId: "owner",
			},
		},
		{
			name: "missing line",
			items: [
				itemFn("owner", {
					...config.items.forge,
					lines: [],
				}),
			],
			error: {
				_tag: "LineNotFoundError",
				itemId: "owner",
				lineUid: line.uid,
			},
		},
	])("preserves the canonical $name failure before later batch failures", ({ items, error }) => {
		const runtime = runtimeFn(items);
		const later = {
			...job,
			id: "job:a",
			ownerItemId: "missing-later",
		};
		const runFn = <Error>(effect: Effect.Effect<unknown, Error, RuntimeFx>) =>
			Effect.runSync(
				Effect.flip(effect).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(
							runtimeFn([
								itemFn(),
							]),
						),
					}),
				),
			);
		expect(
			runFn(
				resolveJobRunnableFx({
					job,
					runtime,
				}),
			),
		).toMatchObject(error);
		expect(
			runFn(
				resolveJobsStepRunnableFx({
					jobs: [
						job,
						later,
					],
					runtime,
				}),
			),
		).toMatchObject(error);
	});

	it("preserves first owner, first line, and any terminal occurrence in malformed duplicate snapshots", () => {
		const blocked = {
			...config.items.forge,
			lines: [
				{
					...line,
					enable: false,
				},
			],
		};
		const firstOwner = runtimeFn([
			itemFn("owner", blocked),
			itemFn(),
		]);
		const firstLine = runtimeFn([
			itemFn("owner", {
				...blocked,
				lines: [
					...blocked.lines,
					line,
				],
			}),
		]);
		const anyTerminal = runtimeFn([
			itemFn("owner", blocked),
			itemFn("owner", config.items.forge, terminal),
		]);
		expect(runBothFn(firstOwner)).toEqual([
			false,
			false,
		]);
		expect(runBothFn(firstLine)).toEqual([
			false,
			false,
		]);
		expect(runBothFn(anyTerminal)).toEqual([
			true,
			true,
		]);
	});

	it("returns batch entries in input order with distinct owner availability", () => {
		const later = {
			...job,
			id: "job:a",
			ownerItemId: "blocked",
		};
		const runtime = runtimeFn(
			[
				itemFn(),
				itemFn("blocked", {
					...config.items.forge,
					lines: [
						{
							...line,
							enable: false,
						},
					],
				}),
			],
			[
				job,
				later,
			],
		);
		const result = Effect.runSync(
			resolveJobsStepRunnableFx({
				jobs: [
					job,
					later,
				],
				runtime,
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtimeFn([])),
				}),
			),
		);
		expect([
			...result,
		]).toEqual([
			[
				"job:z",
				true,
			],
			[
				"job:a",
				false,
			],
		]);
	});

	it("keeps ready-job status distinct from fixed-step earnings and preserves duplicate-ID overwrite", () => {
		const readyJob = {
			...job,
			remainingMs: 0,
		};
		for (const enable of [
			true,
			false,
		]) {
			const runtime = runtimeFn(
				[
					itemFn("owner", {
						...config.items.forge,
						lines: [
							{
								...line,
								enable,
							},
						],
					}),
				],
				[
					readyJob,
				],
			);
			const result = Effect.runSync(
				Effect.gen(function* () {
					const status = yield* resolveActiveJobStatusFx({
						job: readyJob,
						runtime,
					});
					const single = yield* resolveJobRunnableFx({
						job: readyJob,
						runtime,
					});
					const batch = yield* resolveJobsStepRunnableFx({
						jobs: [
							readyJob,
						],
						runtime,
					});
					// These duplicate identities are transient precedence fixtures, not admitted Runtime.
					const readyLast = yield* resolveJobsStepRunnableFx({
						jobs: [
							job,
							readyJob,
						],
						runtime,
					});
					const workingLast = yield* resolveJobsStepRunnableFx({
						jobs: [
							readyJob,
							job,
						],
						runtime,
					});
					return {
						status,
						single,
						batch: batch.get(job.id),
						readyLast: readyLast.get(job.id),
						workingLast: workingLast.get(job.id),
					};
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtimeFn([])),
					}),
				),
			);
			expect(result).toEqual({
				status: enable ? "awaiting-outcome" : "paused",
				single: enable,
				batch: false,
				readyLast: false,
				workingLast: enable,
			});
		}
	});

	it("rebuilds each batch from its exact runtime while unchanged owners see nearby and held changes", () => {
		const owner = liveOwnerFn();
		const nearWater = itemFn("water", config.items.water, {
			...board,
			position: {
				x: 1,
				y: 0,
			},
		});
		const farWater = {
			...nearWater,
			location: {
				...board,
				position: {
					x: 3,
					y: 0,
				},
			},
		};
		const hiddenTool = itemFn("tool", config.items.tool, {
			scope: "input",
			ownerItemId: owner.id,
			lineUid: line.uid,
			inputIndex: 0,
		});
		const enabled = runtimeFn([
			owner,
			nearWater,
		]);
		const moved = runtimeFn([
			owner,
			farWater,
		]);
		const disabled = runtimeFn([
			owner,
			nearWater,
			hiddenTool,
		]);
		expect(runBothFn(enabled, job, disabled)).toEqual([
			true,
			true,
		]);
		expect(runBothFn(moved, job, enabled)).toEqual([
			false,
			false,
		]);
		expect(runBothFn(disabled, job, enabled)).toEqual([
			false,
			false,
		]);
		expect(runBothFn(enabled, job, disabled)).toEqual([
			true,
			true,
		]);
	});
});
