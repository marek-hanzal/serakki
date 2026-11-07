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
	itemFn,
	job,
	liveOwnerFn,
	runRunnablePathsFn,
	runtimeFn,
} from "./resolveJobRunnableFx.snapshot.test/fixture";

describe("active-job pinned snapshot resolution", () => {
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
			name: "missing Production",
			items: [
				itemFn("owner", {
					...config.items.forge,
					production: undefined,
				}),
			],
			error: {
				_tag: "ProductionLineNotFoundError",
				itemId: "owner",
				productionUid: job.productionUid,
			},
		},
	])("preserves the canonical $name failure before later batch failures", ({ items, error }) => {
		const runtime = runtimeFn(items);
		const snapshot = Effect.runSync(createJobRunnableSnapshotFx(runtime));
		const effects = [
			resolveJobRunnableFx({
				job,
				runtime,
				snapshot,
			}).pipe(Effect.asVoid),
			resolveJobRunnableFx({
				job,
				runtime,
			}).pipe(Effect.asVoid),
			resolveJobsStepRunnableFx({
				jobs: [
					job,
					{
						...job,
						id: "later",
						ownerItemId: "missing-later",
					},
				],
				runtime,
			}).pipe(Effect.asVoid),
		];
		for (const effect of effects)
			expect(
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
						lines: config.items.forge.production!.lines.map((line) => ({
							...line,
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

	it("uses the same live continuation decision for ready-job status and fixed-step settlement", () => {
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
							lines: config.items.forge.production!.lines.map((line) => ({
								...line,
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
					return {
						status: yield* resolveActiveJobStatusFx({
							job: readyJob,
							runtime,
						}),
						projected: yield* resolveActiveJobStatusFx({
							job: readyJob,
							runtime,
							snapshot,
						}),
						single: yield* resolveJobRunnableFx({
							job: readyJob,
							runtime,
						}),
						batch: (yield* resolveJobsStepRunnableFx({
							jobs: [
								readyJob,
							],
							runtime,
						})).get(job.id),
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
				projected: enable ? "awaiting-outcome" : "paused",
				single: enable,
				batch: enable,
			});
		}
	});

	it("rebuilds each batch from its exact Runtime while unchanged owners see nearby Board changes", () => {
		const owner = liveOwnerFn();
		const near = itemFn("water", config.items.water, {
			...board,
			position: {
				x: 1,
				y: 0,
			},
		});
		const enabled = runtimeFn([
			owner,
			near,
		]);
		const moved = runtimeFn([
			owner,
			{
				...near,
				location: {
					...board,
					position: {
						x: 3,
						y: 0,
					},
				},
			},
		]);
		const disabled = runtimeFn([
			owner,
			near,
			itemFn("tool", config.items.tool, {
				...board,
				position: {
					x: 2,
					y: 0,
				},
			}),
		]);
		expect(runRunnablePathsFn(enabled, job, disabled)).toEqual([
			true,
			true,
			true,
		]);
		expect(runRunnablePathsFn(moved, job, enabled)).toEqual([
			false,
			false,
			false,
		]);
		expect(runRunnablePathsFn(disabled, job, enabled)).toEqual([
			false,
			false,
			false,
		]);
		expect(runRunnablePathsFn(enabled, job, disabled)).toEqual([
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
						runtime: {
							...runtime,
						},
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
