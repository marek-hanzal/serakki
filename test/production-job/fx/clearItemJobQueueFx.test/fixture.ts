import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const clearItemJobQueueConfig = createJobTestConfig(3);

export const clearItemJobQueueState = {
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
	items: [
		{
			id: "runtime:forge:primary",
			itemUid: "forge",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: "runtime:forge:other",
			itemUid: "forge",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
		},
		...Array.from(
			{
				length: 3,
			},
			(_, index) => ({
				id: index === 0 ? "active:material" : `active:material:${index}`,
				itemUid: "water",
				location: {
					scope: "job" as const,
					jobId: "job:active",
					inputIndex: 0,
				},
			}),
		),
		{
			id: "active:reservation",
			itemUid: "tool",
			location: {
				scope: "reserved",
				jobId: "job:active",
				inputIndex: 1,
			},
		},
	],
	jobs: [
		{
			id: "job:active",
			ownerItemId: "runtime:forge:primary",
			lineUid: "line:forge:run",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
			durationMs: 1_000,
			remainingMs: 800,
		},
	],
	jobQueue: [
		{
			id: "job:queued:first",
			ownerItemId: "runtime:forge:primary",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
		},
		{
			id: "job:queued:other:first",
			ownerItemId: "runtime:forge:other",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
		},
		{
			id: "job:queued:second",
			ownerItemId: "runtime:forge:primary",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
		},
		{
			id: "job:queued:other:second",
			ownerItemId: "runtime:forge:other",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
		},
	],
} satisfies StateSchema.Type;
