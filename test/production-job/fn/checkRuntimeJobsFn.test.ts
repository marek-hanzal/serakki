import { describe, expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";

const config = createJobTestConfig(2);
const owner = {
	id: "runtime:forge",
	item: config.items.forge,
	location: {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},
	revision: "owner",
};
const jobFn = (id: string, overrides: Partial<RuntimeSchema.Type["jobs"][number]> = {}) => ({
	id,
	ownerItemId: owner.id,
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
	durationMs: 1000,
	remainingMs: 1000,
	...overrides,
});
const runtimeFn = (patch: Partial<RuntimeSchema.Type> = {}): RuntimeSchema.Type => ({
	time: 720,
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: owner.location.space,
	spaceUidByInstance: {
		[owner.location.space]: "home",
	},
	defaultProductionByOwnerItemId: {},
	items: [
		owner,
	],
	jobs: [],
	jobQueue: [],
	...patch,
});

describe("checkRuntimeJobsFn", () => {
	it("rejects timer buckets in Production work even when their Line definition exists", () => {
		const line = {
			...config.items.forge.production!.lines[0],
			uid: "terminal",
		};
		const terminalOwner = {
			...owner,
			item: {
				...owner.item,
				interval: [
					{
						uid: "phase",
						intervalMs: 100,
						lines: [
							{
								...line,
								weight: 1,
							},
						],
					},
				],
			},
		};
		const request = {
			id: "terminal",
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "interval",
				uid: "phase",
				lineUid: line.uid,
			}),
		};
		for (const candidate of [
			runtimeFn({
				items: [
					terminalOwner,
				],
				jobQueue: [
					request,
				],
			}),
			runtimeFn({
				items: [
					terminalOwner,
				],
				jobs: [
					{
						...jobFn("terminal"),
						...request,
					},
				],
			}),
		])
			expect(
				checkRuntimeJobsFn({
					runtime: candidate,
				}),
			).toContainEqual({
				type: RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
				jobId: request.id,
				ownerItemId: owner.id,
				executionUid: request.executionUid,
			});
	});

	it("reports invalid paid Jobs without requiring already consumed material to remain alive", () => {
		const runtime = runtimeFn({
			jobs: [
				jobFn("valid"),
				jobFn("valid"),
				jobFn("third"),
				jobFn("missing-owner", {
					ownerItemId: "missing",
				}),
				jobFn("missing-line", {
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "missing",
					}),
				}),
				jobFn("invalid-time", {
					remainingMs: 2000,
				}),
			],
		});
		expect(
			checkRuntimeJobsFn({
				runtime,
			}).map(({ type }) => type),
		).toEqual([
			RuntimeCheckIssueEnumSchema.enum.DuplicateJobId,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerMultipleActive,
			RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
			RuntimeCheckIssueEnumSchema.enum.JobQueueExceeded,
			RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
		]);
	});
});
