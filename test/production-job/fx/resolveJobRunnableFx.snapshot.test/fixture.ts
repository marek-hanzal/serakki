import { Effect } from "effect";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { readJobRunBlockersFx } from "~/production-job/fx/readJobRunBlockersFx";
import { resolveJobsStepRunnableFx } from "~/production-job/fx/resolveJobsStepRunnableFx";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";

export const RunnableUids = {
	ready: 1101,
	readyGroup: 1102,
	water: 1103,
	waterGroup: 1104,
	tool: 1105,
	toolGroup: 1106,
} as const;
export const RunnableIds = {
	space: 1,
	owner: 1001,
	blocked: 1002,
	water: 1003,
	tool: 1004,
	revision: 5001,
	jobZ: 2002,
	jobA: 2001,
	later: 2003,
	missingLater: 9001,
} as const;

const baseConfig = createJobTestConfig();
export const config = GameConfigSchema.parse({
	...baseConfig,
	items: {
		...baseConfig.items,
		[JobTestUids.forge]: {
			...baseConfig.items[JobTestUids.forge],
			production: {
				...baseConfig.items[JobTestUids.forge].production!,
				lines: baseConfig.items[JobTestUids.forge].production!.lines.map((line) => ({
					...line,
					runWhile: undefined,
				})),
			},
			conditions: [
				...baseConfig.items[JobTestUids.forge].conditions,
				{
					uid: RunnableUids.ready,
					title: "Water without tool",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: RunnableUids.readyGroup,
						title: "Water without tool",
						not: false,
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								query: {
									selector: {
										type: "item",
										itemUid: JobTestUids.water,
									},
									distance: "close",
								},
							},
							{
								type: "range",
								min: 1,
								not: true,
								query: {
									selector: {
										type: "item",
										itemUid: JobTestUids.tool,
									},
									distance: "any",
								},
							},
						],
					},
				},
				{
					uid: RunnableUids.water,
					title: "Nearby water",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: RunnableUids.waterGroup,
						title: "Nearby water",
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								query: {
									selector: {
										type: "item",
										itemUid: JobTestUids.water,
									},
									distance: "close",
								},
							},
						],
						not: false,
					},
				},
				{
					uid: RunnableUids.tool,
					title: "Tool exists",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: RunnableUids.toolGroup,
						title: "Tool exists",
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								query: {
									selector: {
										type: "item",
										itemUid: JobTestUids.tool,
									},
									distance: "any",
								},
							},
						],
						not: false,
					},
				},
			],
		},
	},
});
export const preparedConfig = prepareGameConfigFn(config);
export const line = config.items[JobTestUids.forge].production!.lines[0];
export const board = {
	space: RunnableIds.space,
	position: {
		x: 0,
		y: 0,
	},
} as const;
export const job: JobSchema.Type = {
	id: RunnableIds.jobZ,
	ownerItemId: RunnableIds.owner,
	productionUid: line.uid,
	durationMs: 1_000,
	remainingMs: 500,
};

// Malformed duplicate identities are deliberate resolver precedence fixtures, not engine-valid states.
export const itemFn = (
	id: number = RunnableIds.owner,
	item: ItemSchema.Type = config.items[JobTestUids.forge],
	location: BoardLocationSchema.Type = board,
): RuntimeItemSchema.Type => ({
	id,
	item,
	location,
	revision: RunnableIds.revision,
});

export const runtimeFn = (
	items: RuntimeItemSchema.Type[],
	jobs: JobSchema.Type[] = [
		job,
	],
): RuntimeSchema.Type => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: RunnableIds.space,
	spaces: [
		{
			id: RunnableIds.space,
			ownerId: 0,
			creatingDef: JobTestUids.home,
			activeDef: JobTestUids.home,
		},
	],
	items,
	jobs,
});

export const runRunnablePathsFn = (
	runtime: RuntimeSchema.Type,
	selectedJob = job,
	ambient = runtimeFn([]),
) =>
	Effect.runSync(
		Effect.gen(function* () {
			const snapshot = yield* createJobRunnableSnapshotFx(runtime);
			const blockers = yield* readJobRunBlockersFx({
				job: selectedJob,
				runtime,
			});
			const batch = yield* resolveJobsStepRunnableFx({
				jobs: [
					selectedJob,
				],
				runtime,
			});
			const projected = yield* snapshot.resolveRunnableFx({
				job: selectedJob,
				runtime,
			});
			return [
				blockers.length === 0,
				batch.get(selectedJob.id),
				projected,
			];
		}).pipe(
			Effect.provideService(GameConfigFx, preparedConfig),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(ambient),
			}),
		),
	);

export const liveOwnerFn = () =>
	itemFn(RunnableIds.owner, {
		...config.items[JobTestUids.forge],
		production: {
			...config.items[JobTestUids.forge].production!,
			lines: config.items[JobTestUids.forge].production!.lines.map((production) => ({
				...production,
				runWhile: RunnableUids.ready,
			})),
		},
	});
