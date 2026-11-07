import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { describe, expect, it } from "vitest";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";
import type { JobSchema } from "~/production-job/schema/JobSchema";

const config = createJobTestConfig();
const owner: RuntimeItemSchema.Type = {
	id: "owner",
	revision: "revision:owner",
	item: config.items.forge!,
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
};
const job: JobSchema.Type = {
	id: "job",
	ownerItemId: owner.id,
	productionUid: "line:forge:run",
	durationMs: 1000,
	remainingMs: 1000,
};
const runtimeFn = (overrides: Partial<RuntimeSchema.Type>): RuntimeSchema.Type => ({
	time: 720,
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	defaultProductionByOwnerItemId: {},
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
					ownerItemId: "missing",
					productionUid: "missing-line",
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
				ownerItemId: "missing",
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
		const count = 3;
		const owners = Array.from(
			{
				length: count,
			},
			(_, index) => ({
				...owner,
				id: `owner:${index}`,
				item: {
					...owner.item,
					production: {
						...owner.item.production,
						lines: owner.item.production?.lines ?? [],
					},
				},
				location: {
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: index % 15,
						y: Math.floor(index / 15),
					},
				},
			}),
		);
		const jobs = owners.map((item) => ({
			...job,
			id: `job:${item.id}`,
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
