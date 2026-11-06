import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { resolveJobRunnableFx } from "~/production-job/fx/resolveJobRunnableFx";
import { resolveJobsStepRunnableFx } from "~/production-job/fx/resolveJobsStepRunnableFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import {
	board,
	config,
	preparedConfig,
	heldFn,
	itemFn,
	job,
	line,
	liveOwnerFn,
	runRunnablePathsFn,
	runtimeFn,
} from "./resolveJobRunnableFx.snapshot.test/fixture";

describe("active-job pinned snapshot resolution", () => {
	it.each([
		"job",
		"reserved",
	] as const)(
		"keeps fired Lifetime %s material runnable without recharging its inputs",
		(scope) => {
			const runtime = runtimeFn([
				itemFn(),
				heldFn(scope, {
					schedule: {
						remainingDurationMs: 0,
					},
				}),
			]);
			expect(runRunnablePathsFn(runtime)).toEqual([
				true,
				true,
				true,
			]);
			const snapshot = Effect.runSync(createJobRunnableSnapshotFx(runtime));
			for (const selectedSnapshot of [
				undefined,
				snapshot,
			])
				expect(
					Effect.runSync(
						resolveActiveJobStatusFx({
							job: {
								...job,
								remainingMs: 0,
							},
							runtime,
							snapshot: selectedSnapshot,
						}).pipe(Effect.provideService(GameConfigFx, preparedConfig)),
					),
				).toBe("awaiting-outcome");
		},
	);

	it.each([
		"job",
		"reserved",
	] as const)("ignores another Job's %s material when its Lifetime already fired", (scope) => {
		const owned = heldFn(scope);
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
			runRunnablePathsFn(
				runtimeFn([
					itemFn(),
					owned,
					unrelated,
				]),
			),
		).toEqual([
			true,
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
			name: "missing Production",
			items: [
				itemFn("owner", {
					...config.items.forge,
					production: undefined,
				}),
			],
			error: {
				_tag: "ItemLineUseNotFoundError",
				itemId: "owner",
				executionUid: job.executionUid,
			},
		},
	])("preserves the canonical $name failure before later batch failures", ({ items, error }) => {
		const runtime = runtimeFn(items);
		const snapshot = Effect.runSync(createJobRunnableSnapshotFx(runtime));
		const later = {
			...job,
			id: "job:a",
			ownerItemId: "missing-later",
		};
		const runFn = <Error>(effect: Effect.Effect<unknown, Error, RuntimeFx | GameConfigFx>) =>
			Effect.runSync(
				Effect.flip(effect).pipe(
					Effect.provideService(GameConfigFx, preparedConfig),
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
					snapshot,
				}),
			),
		).toMatchObject(error);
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
					production: {
						...config.items.forge.production!,
						lines: config.items.forge.production!.lines.map((production) => ({
							...production,
							available: "condition:nighttime",
						})),
					},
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
				Effect.provideService(GameConfigFx, preparedConfig),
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

	it("uses the same continuation decision for ready-job status and fixed-step settlement", () => {
		for (const enable of [
			true,
			false,
		]) {
			const readyJob = {
				...job,
				remainingMs: 0,
			};
			const runtime = runtimeFn(
				[
					itemFn("owner", {
						...config.items.forge,
						production: {
							...config.items.forge.production!,
							lines: config.items.forge.production!.lines.map((production) => ({
								...production,
								available: enable ? "condition:daytime" : "condition:nighttime",
							})),
						},
					}),
				],
				[
					readyJob,
				],
			);
			const result = Effect.runSync(
				Effect.gen(function* () {
					const snapshot = yield* createJobRunnableSnapshotFx(runtime);
					const status = yield* resolveActiveJobStatusFx({
						job: readyJob,
						runtime,
					});
					const projectedStatus = yield* resolveActiveJobStatusFx({
						job: readyJob,
						runtime,
						snapshot,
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
					return {
						status,
						projectedStatus,
						single,
						batch: batch.get(job.id),
					};
				}).pipe(
					Effect.provideService(GameConfigFx, preparedConfig),
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtimeFn([])),
					}),
				),
			);
			expect(result).toEqual({
				status: enable ? "awaiting-outcome" : "paused",
				projectedStatus: enable ? "awaiting-outcome" : "paused",
				single: enable,
				batch: enable,
			});
		}
	});

	it("rebuilds each batch from its exact runtime while unchanged owners see nearby and held changes", () => {
		const owner = liveOwnerFn();
		const selectedJob = {
			...job,
		};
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
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: line.uid,
			}),
			inputIndex: 0,
		});
		const enabled = runtimeFn(
			[
				owner,
				nearWater,
			],
			[
				selectedJob,
			],
		);
		const moved = runtimeFn(
			[
				owner,
				farWater,
			],
			[
				selectedJob,
			],
		);
		const disabled = runtimeFn(
			[
				owner,
				nearWater,
				hiddenTool,
			],
			[
				selectedJob,
			],
		);
		expect(runRunnablePathsFn(enabled, selectedJob, disabled)).toEqual([
			true,
			true,
			true,
		]);
		expect(runRunnablePathsFn(moved, selectedJob, enabled)).toEqual([
			false,
			false,
			false,
		]);
		expect(runRunnablePathsFn(disabled, selectedJob, enabled)).toEqual([
			false,
			false,
			false,
		]);
		expect(runRunnablePathsFn(enabled, selectedJob, disabled)).toEqual([
			true,
			true,
			true,
		]);
	});

	it("rejects another Runtime before and after building the projection lookup", () => {
		const runtime = runtimeFn([
			itemFn(),
		]);
		const snapshot = Effect.runSync(createJobRunnableSnapshotFx(runtime));
		const other = {
			...runtime,
		};
		for (const materialized of [
			false,
			true,
		]) {
			if (materialized)
				Effect.runSync(
					resolveActiveJobStatusFx({
						job,
						runtime,
						snapshot,
					}).pipe(Effect.provideService(GameConfigFx, preparedConfig)),
				);
			const exit = Effect.runSync(
				Effect.exit(
					resolveActiveJobStatusFx({
						job,
						runtime: other,
						snapshot,
					}),
				).pipe(Effect.provideService(GameConfigFx, preparedConfig)),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(Cause.hasDies(exit.cause)).toBe(true);
				expect(Cause.squash(exit.cause)).toMatchObject({
					message: "Job runnable snapshot does not match Runtime.",
				});
			}
		}
	});
});
