import { describe, expect, it } from "vitest";

import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";
import type { JobSchema } from "~/production-job/schema/JobSchema";

const Ids = {
	space: 1,
	owner: 1001,
	revision: 1002,
	job: 2001,
	missingOwner: 9001,
	missingLine: 999,
} as const;

const config = createJobTestConfig();
const owner: RuntimeItemSchema.Type = {
	id: Ids.owner,
	revision: Ids.revision,
	item: config.items[JobTestUids.forge]!,
	location: {
		space: Ids.space,
		position: {
			x: 0,
			y: 0,
		},
	},
};
const job: JobSchema.Type = {
	id: Ids.job,
	ownerItemId: owner.id,
	productionUid: JobTestUids.line,
	durationMs: 1000,
	remainingMs: 1000,
};
const runtimeFn = (overrides: Partial<RuntimeSchema.Type>): RuntimeSchema.Type => ({
	time: 720,
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: Ids.space,
	spaces: [
		{
			id: Ids.space,
			ownerId: 0,
			creatingDef: JobTestUids.home,
			activeDef: JobTestUids.home,
		},
	],
	items: [
		owner,
	],
	jobs: [],
	...overrides,
});

describe("job checker snapshot indexes", () => {
	it("keeps first-occurrence lookups and diagnostic order for conflicting duplicate identities", () => {
		const runtime = runtimeFn({
			items: [
				owner,
				{
					...owner,
					item: {
						...owner.item,
					},
				},
			],
			jobs: [
				{
					...job,
					remainingMs: 2000,
				},
				{
					...job,
					ownerItemId: Ids.missingOwner,
					productionUid: Ids.missingLine,
				},
			],
		});
		expect(
			checkRuntimeJobsFn({
				runtime,
			}),
		).toEqual([
			{
				type: RuntimeCheckIssueEnumSchema.enum.DuplicateJobId,
				jobId: job.id,
			},
			{
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
				jobId: job.id,
				ownerItemId: Ids.missingOwner,
			},
			...Array.from(
				{
					length: 2,
				},
				() => ({
					type: RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
					jobId: job.id,
					durationMs: 1000,
					remainingMs: 2000,
					reason: "remaining-exceeds-duration",
				}),
			),
		]);
	});

	it("admits one valid paid Job per owner", () => {
		const ownerIds = [
			1003,
			1005,
			1007,
		];
		const jobIds = [
			2002,
			2003,
			2004,
		];
		const owners = ownerIds.map((id, index) => ({
			...owner,
			id,
			item: {
				...owner.item,
				production: {
					...owner.item.production,
					lines: owner.item.production?.lines ?? [],
				},
			},
			location: {
				space: Ids.space,
				position: {
					x: index % 15,
					y: Math.floor(index / 15),
				},
			},
		}));
		const jobs = owners.map((item, index) => ({
			...job,
			id: jobIds[index],
			ownerItemId: item.id,
		}));
		const runtime = runtimeFn({
			items: owners,
			jobs,
		});
		expect(
			checkRuntimeJobsFn({
				runtime,
			}),
		).toEqual([]);
	});
});
