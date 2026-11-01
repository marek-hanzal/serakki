import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { describe, expect, it } from "vitest";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";
import type { JobSchema } from "~/production-job/schema/JobSchema";

const config = createJobTestConfig(1);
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
	lineUid: "line:forge:run",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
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
	jobQueue: [],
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
						lines: [],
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
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "missing-line",
					}),
				},
			],
			jobQueue: [
				{
					id: job.id,
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: job.lineUid,
					}),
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
				type: RuntimeCheckIssueEnumSchema.enum.DuplicateJobId,
				jobId: job.id,
			},
			{
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
				jobId: job.id,
				ownerItemId: "missing",
			},
			{
				type: RuntimeCheckIssueEnumSchema.enum.JobQueueExceeded,
				ownerItemId: owner.id,
				jobIds: [
					job.id,
					job.id,
				],
				maxQueueSize: 1,
				queueSize: 2,
			},
			...Array.from(
				{
					length: 3,
				},
				() => ({
					type: RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
					jobId: job.id,
					durationMs: 1000,
					remainingMs: 2000,
					reason: "remaining-exceeds-duration",
				}),
			),
			...owner.item.lines[0].input.flatMap((input, inputIndex) =>
				input.type === "materials"
					? [
							{
								type: RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
								jobId: job.id,
								ownerItemId: owner.id,
								inputIndex,
								quantity: 0,
								required: input.quantity,
							},
						]
					: [],
			),
		]);
	});

	it("retains transitive consumed ownership diagnostics in snapshot order across cycles and duplicates", () => {
		const consumed: RuntimeItemSchema.Type = {
			...owner,
			id: "consumed",
			location: {
				scope: "job",
				jobId: job.id,
				inputIndex: 0,
			},
		};
		const input: RuntimeItemSchema.Type = {
			...owner,
			id: "input",
			location: {
				scope: "input",
				ownerItemId: consumed.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: job.lineUid,
				}),
				inputIndex: 0,
			},
		};
		const nestedMaterial: RuntimeItemSchema.Type = {
			...owner,
			id: "reserved",
			location: {
				scope: "reserved",
				jobId: "nested",
				inputIndex: 1,
			},
		};
		const nestedJob = {
			...job,
			id: "nested",
			ownerItemId: input.id,
		};
		const runtime = runtimeFn({
			items: [
				owner,
				nestedMaterial,
				consumed,
				input,
				{
					...owner,
					id: input.id,
				},
				{
					...consumed,
					location: {
						scope: "input",
						ownerItemId: nestedMaterial.id,
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: job.lineUid,
						}),
						inputIndex: 0,
					},
				},
			],
			jobs: [
				nestedJob,
				job,
				{
					...nestedJob,
					ownerItemId: "missing",
				},
			],
			jobQueue: [
				{
					id: "nested-request",
					ownerItemId: nestedMaterial.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: job.lineUid,
					}),
				},
				{
					id: "root-request",
					ownerItemId: consumed.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: job.lineUid,
					}),
				},
			],
		});
		expect(
			checkRuntimeJobsFn({
				runtime,
			}).filter(
				(issue) => issue.type === RuntimeCheckIssueEnumSchema.enum.JobConsumedMaterialState,
			),
		).toEqual([
			{
				type: RuntimeCheckIssueEnumSchema.enum.JobConsumedMaterialState,
				itemId: consumed.id,
				jobId: job.id,
				ownedItemIds: [
					consumed.id,
					input.id,
					input.id,
					consumed.id,
					nestedMaterial.id,
				],
				ownedJobIds: [
					nestedJob.id,
					nestedJob.id,
				],
				requestIds: [
					"nested-request",
					"root-request",
				],
			},
		]);
	});

	it("bounds collection reads for many valid owners, queued requests and consumed roots", () => {
		let visits = 0;
		const countedFn = <Value>(values: Value[]) =>
			new Proxy(values, {
				get(target, key, receiver) {
					if (typeof key === "string" && /^\d+$/.test(key)) visits++;
					return Reflect.get(target, key, receiver);
				},
			});
		const count = 150;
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
						maxQueueSize: 2,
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
		const materials: RuntimeItemSchema.Type[] = jobs.flatMap((active) => [
			...Array.from(
				{
					length: 3,
				},
				(_, index) => ({
					...owner,
					id: `material:${active.id}:${index}`,
					item: config.items.water,
					location: {
						scope: "job" as const,
						jobId: active.id,
						inputIndex: 0,
					},
				}),
			),
			{
				...owner,
				id: `tool:${active.id}`,
				item: config.items.tool,
				location: {
					scope: "reserved" as const,
					jobId: active.id,
					inputIndex: 1,
				},
			},
		]);
		const runtime = runtimeFn({
			items: countedFn([
				...owners,
				...materials,
			]),
			jobs: countedFn(jobs),
			jobQueue: countedFn(
				jobs.map((active) => ({
					id: `request:${active.id}`,
					ownerItemId: active.ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: active.lineUid,
					}),
				})),
			),
		});
		expect(
			checkRuntimeJobsFn({
				runtime,
			}),
		).toEqual([]);
		expect(visits).toBeLessThanOrEqual(8 * (owners.length + materials.length));
	});
});
