import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { createJobRunnableSnapshotFx } from "~/line-execution/fx/createJobRunnableSnapshotFx";
import { resolveJobRunnableFx } from "~/line-execution/fx/resolveJobRunnableFx";
import { resolveJobsStepRunnableFx } from "~/line-execution/fx/resolveJobsStepRunnableFx";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";

const baseConfig = createJobTestConfig();
export const config = GameConfigSchema.parse({
	...baseConfig,
	ruleSets: [
		...baseConfig.ruleSets,
		{
			uid: "ruleset:runnable:water",
			title: "Nearby water",
			rules: [
				{
					type: "exists",
					not: false,
					query: {
						selector: {
							type: "item",
							itemUid: "water",
						},
						distance: "close",
					},
				},
			],
		},
		{
			uid: "ruleset:runnable:tool",
			title: "Tool exists",
			rules: [
				{
					type: "exists",
					not: false,
					query: {
						selector: {
							type: "item",
							itemUid: "tool",
						},
						distance: "any",
					},
				},
			],
		},
	],
	conditions: [
		...baseConfig.conditions,
		{
			uid: "condition:runnable:water",
			title: "Nearby water",
			ruleSets: [
				{
					ruleSetUid: "ruleset:runnable:water",
					not: false,
				},
			],
		},
		{
			uid: "condition:runnable:tool",
			title: "Tool exists",
			ruleSets: [
				{
					ruleSetUid: "ruleset:runnable:tool",
					not: false,
				},
			],
		},
	],
});
export const preparedConfig = prepareGameConfigFn(config);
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
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: line.uid,
	}),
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
	defaultProductionByOwnerItemId: {},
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
			Effect.provideService(GameConfigFx, preparedConfig),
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
				enable: "condition:runnable:water",
				disable: "condition:runnable:tool",
			},
		],
	});
