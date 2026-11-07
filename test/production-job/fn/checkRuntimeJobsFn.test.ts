import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { describe, expect, it } from "vitest";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";

const config = createJobTestConfig(2);
const owner = {
	id: "runtime:forge",
	item: config.items.forge,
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

	revision: "revision:owner",
} satisfies RuntimeItemSchema.Type;
const job = (id: string, overrides: Partial<RuntimeSchema.Type["jobs"][number]> = {}) => ({
	id,
	ownerItemId: owner.id,
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
	durationMs: 1_000,
	remainingMs: 1_000,
	revision: `revision:${id}`,
	...overrides,
});

describe("checkRuntimeJobsFn", () => {
	it("rejects timer buckets in Production work even when their Line definition exists", () => {
		const terminalLine = {
			...config.items.forge!.production!.lines[0]!,
			uid: "line:forge:terminal",
		};
		const terminalOwner = {
			...owner,
			item: {
				...owner.item,
				lifetime: {
					durationMs: 100,
					lines: [
						{
							...terminalLine,
							weight: 1,
						},
					],
				},
			},
		} satisfies RuntimeItemSchema.Type;
		const runtime = {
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
				terminalOwner,
			],
			jobs: [],
			jobQueue: [],
			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		const request = {
			id: "request:terminal",
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "lifetime",
				uid: terminalLine.uid,
			}),
		};
		const activeJob = {
			...job("job:terminal"),
			lineUid: terminalLine.uid,
			executionUid: readItemLineUseUidFn({
				type: "lifetime",
				uid: terminalLine.uid,
			}),
		};
		for (const candidate of [
			{
				...runtime,
				jobQueue: [
					request,
				],
			},
			{
				...runtime,
				jobs: [
					activeJob,
				],
			},
		])
			expect(
				checkRuntimeJobsFn({
					runtime: candidate,
				}),
			).toContainEqual({
				type: RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
				jobId: candidate.jobQueue[0]?.id ?? activeJob.id,
				ownerItemId: owner.id,
				executionUid: request.executionUid,
			});
	});

	it("reports invalid jobs and job-owned material locations", () => {
		const invalidOwner = {
			...owner,
			location: {
				scope: "input",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				inputIndex: 0,
			},
		} satisfies RuntimeItemSchema.Type;
		const runtime = {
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
				invalidOwner,
				{
					id: "runtime:tool:missing-job",
					item: config.items.tool,
					location: {
						scope: "reserved",
						jobId: "job:missing",
						inputIndex: 1,
					},

					revision: "revision:tool:missing-job",
				},
				{
					id: "runtime:tool:wrong-input",
					item: config.items.tool,
					location: {
						scope: "reserved",
						jobId: "job:third",
						inputIndex: 0,
					},

					revision: "revision:tool:wrong-input",
				},
				{
					id: "runtime:tool:missing-slot",
					item: config.items.tool,
					location: {
						scope: "reserved",
						jobId: "job:third",
						inputIndex: 99,
					},
					revision: "revision:tool:missing-slot",
				},
				{
					id: "runtime:water:wrong-mode",
					item: config.items.water,
					location: {
						scope: "reserved",
						jobId: "job:third",
						inputIndex: 0,
					},
					revision: "revision:water:wrong-mode",
				},
			],
			jobs: [
				job("job:valid"),
				job("job:valid"),
				job("job:third"),
				job("job:missing-owner", {
					ownerItemId: "runtime:missing",
				}),
				job("job:missing-line", {
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:missing",
					}),
				}),
				job("job:invalid-time", {
					durationMs: 1_000,
					remainingMs: 2_000,
				}),
			],

			jobQueue: [],
			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		expect(
			checkRuntimeJobsFn({
				runtime,
			}).map((issue) => issue.type),
		).toEqual([
			RuntimeCheckIssueEnumSchema.enum.DuplicateJobId,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerMultipleActive,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
			RuntimeCheckIssueEnumSchema.enum.JobQueueExceeded,
			RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialOrphan,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			...Array.from(
				{
					length: 3,
				},
				() => RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
			),
		]);
		expect(
			checkRuntimeJobsFn({
				runtime,
			})
				.filter((issue) => issue.type === RuntimeCheckIssueEnumSchema.enum.JobMaterialInput)
				.map((issue) => ({
					itemId: issue.itemId,
					reason: issue.reason,
				})),
		).toEqual([
			{
				itemId: "runtime:tool:wrong-input",
				reason: "selector-mismatch",
			},
			{
				itemId: "runtime:tool:missing-slot",
				reason: "slot-invalid",
			},
			{
				itemId: "runtime:water:wrong-mode",
				reason: "mode-mismatch",
			},
		]);
	});
});
