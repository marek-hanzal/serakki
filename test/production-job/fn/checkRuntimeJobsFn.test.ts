import { describe, expect, it } from "vitest";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";

const Ids = {
	space: 1,
	owner: 1001,
	revision: 1002,
	job: 2001,
	third: 2002,
	missingOwnerJob: 2003,
	missingLineJob: 2004,
	invalidTimeJob: 2005,
	missingOwner: 9001,
	missingLine: 999,
} as const;

const config = createJobTestConfig();
const owner = {
	id: Ids.owner,
	item: config.items[JobTestUids.forge],
	location: {
		space: Ids.space,
		position: {
			x: 0,
			y: 0,
		},
	},
	revision: Ids.revision,
};
const jobFn = (id: number, overrides: Partial<RuntimeSchema.Type["jobs"][number]> = {}) => ({
	id,
	ownerItemId: owner.id,
	productionUid: JobTestUids.line,
	durationMs: 1000,
	remainingMs: 1000,
	...overrides,
});
const runtimeFn = (patch: Partial<RuntimeSchema.Type> = {}): RuntimeSchema.Type => ({
	time: 720,
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: owner.location.space,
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
	...patch,
});

describe("checkRuntimeJobsFn", () => {
	it("reports invalid paid Jobs without requiring already consumed material to remain alive", () => {
		const runtime = runtimeFn({
			jobs: [
				jobFn(Ids.job),
				jobFn(Ids.job),
				jobFn(Ids.third),
				jobFn(Ids.missingOwnerJob, {
					ownerItemId: Ids.missingOwner,
				}),
				jobFn(Ids.missingLineJob, {
					productionUid: Ids.missingLine,
				}),
				jobFn(Ids.invalidTimeJob, {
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
			RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
		]);
	});
});
