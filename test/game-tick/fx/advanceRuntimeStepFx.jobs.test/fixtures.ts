import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { inputRuntimeTestConfig } from "~test/production-input/support/inputRuntimeTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";

const workshop = inputRuntimeTestConfig.items.workshop!;
export const config = GameConfigSchema.parse({
	...constantConditions,
	...inputRuntimeTestConfig,
	spaces: inputRuntimeTestConfig.spaces.map((space) => ({
		...space,
		width: 15,
		height: 10,
	})),
	meta: {
		...inputRuntimeTestConfig.meta,
		board: {
			width: 15,
			height: 10,
		},
	},
	items: {
		workshop: {
			...workshop,
			lines: [
				{
					...constantLineConditions,
					...workshop.lines[0]!,
					input: [],
				},
			],
			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: workshop.lines[0]!.uid,
						lineUid: workshop.lines[0]!.uid,
						runtimeMs: 500000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
	},
});

export const jobFn = (index: number, remainingMs = 500000): JobSchema.Type => ({
	id: `job:${index}`,
	ownerItemId: `owner:${index}`,
	lineUid: "line:workshop:build",
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: "line:workshop:build",
	}),
	durationMs: 500000,
	remainingMs,
});

export const runtimeFn = (count: number): RuntimeSchema.Type => ({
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
	defaultProductionByOwnerItemId: {},
	jobQueue: [],
	items: Array.from(
		{
			length: count,
		},
		(_, index) => ({
			id: `owner:${index}`,
			revision: `revision:${index}`,
			item: config.items.workshop!,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: index % 15,
					y: Math.floor((index % 150) / 15),
				},
			},
		}),
	),
	jobs: Array.from(
		{
			length: count,
		},
		(_, index) => jobFn(index),
	),
});
