import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { resolveJobRunnableFx } from "~/production-job/fx/resolveJobRunnableFx";
import { resolveJobsStepRunnableFx } from "~/production-job/fx/resolveJobsStepRunnableFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const config = createJobTestConfig();
export const line = config.items.forge.lines[0];
export const board = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;
export const terminal = {
	scope: "terminal",
	origin: board,
} as const;
export const job: JobSchema.Type = {
	id: "job:z",
	ownerItemId: "owner",
	lineUid: line.uid,
	durationMs: 1_000,
	remainingMs: 500,
};

// Malformed duplicate identities are deliberate resolver precedence fixtures, not engine-valid states.
export const itemFn = (
	id = "owner",
	item: ItemSchema.Type = config.items.forge,
	location: LocationSchema.Type = board,
): RuntimeItemSchema.Type => ({
	id,
	item,
	location,
	revision: "unchanged",
});

export const heldFn = (
	scope: "job" | "reserved",
	patch: Partial<RuntimeItemSchema.Type> = {},
): RuntimeItemSchema.Type => ({
	...itemFn("held", config.items.water, {
		scope,
		jobId: job.id,
		inputIndex: 0,
	}),
	...patch,
});

export const runtimeFn = (
	items: RuntimeItemSchema.Type[],
	jobs: JobSchema.Type[] = [
		job,
	],
): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items,
	jobs,
	jobQueue: [],
	defaultLineByOwnerItemId: {},
});

export const runRunnablePathsFn = (
	runtime: RuntimeSchema.Type,
	selectedJob = job,
	ambient = runtimeFn([]),
) =>
	Effect.runSync(
		Effect.gen(function* () {
			const snapshot = yield* createJobRunnableSnapshotFx(runtime);
			const single = yield* resolveJobRunnableFx({
				job: selectedJob,
				runtime,
			});
			const batch = yield* resolveJobsStepRunnableFx({
				jobs: [
					selectedJob,
				],
				runtime,
			});
			const projected = yield* resolveJobRunnableFx({
				job: selectedJob,
				runtime,
				snapshot,
			});
			return [
				single,
				batch.get(selectedJob.id),
				projected,
			];
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(ambient),
			}),
		),
	);

export const liveOwnerFn = () =>
	itemFn("owner", {
		...config.items.forge,
		lines: [
			{
				...line,
				enable: false,
				rules: [
					{
						type: "enable",
						when: [
							{
								type: "exists",
								query: {
									distance: "close",
									selector: {
										type: "item",
										itemUid: "water",
									},
								},
							},
						],
					},
					{
						type: "disable",
						when: [
							{
								type: "exists",
								query: {
									distance: "any",
									selector: {
										type: "item",
										itemUid: "tool",
									},
								},
							},
						],
					},
				],
			},
		],
	});
