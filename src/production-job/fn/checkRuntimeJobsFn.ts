import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readItemQueueSizeFn } from "~/production-job/fn/readItemQueueSizeFn";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import type { DuplicateJobIdIssueSchema } from "~/production-job/schema/DuplicateJobIdIssueSchema";
import type { JobOwnerMissingIssueSchema } from "~/production-job/schema/JobOwnerMissingIssueSchema";
import type { JobOwnerMultipleActiveIssueSchema } from "~/production-job/schema/JobOwnerMultipleActiveIssueSchema";
import type { JobLineMissingIssueSchema } from "~/production-job/schema/JobLineMissingIssueSchema";
import type { JobQueueExceededIssueSchema } from "~/production-job/schema/JobQueueExceededIssueSchema";
import type { JobTimeInvalidIssueSchema } from "~/production-job/schema/JobTimeInvalidIssueSchema";

export namespace checkRuntimeJobsFn {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		/** Lookup data for one exact Runtime, never evidence that its Jobs are valid. */
		readonly owners?: {
			readonly runtime: RuntimeSchema.Type;
			readonly byId: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type>;
		};
	}
}

const readDiagnosticTimeFn = (value: number): JobTimeInvalidIssueSchema.Type["durationMs"] => {
	if (Number.isFinite(value)) return value;
	if (Number.isNaN(value)) return "NaN";
	return value > 0 ? "Infinity" : "-Infinity";
};

const readJobOwnersFn = (runtime: RuntimeSchema.Type) => {
	const owners = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const item of runtime.items) if (!owners.has(item.id)) owners.set(item.id, item);
	return owners;
};

/** Jobs retain paid work only. Admission validates live owners, recipes, queue capacity and time. */
export const checkRuntimeJobsFn = ({
	runtime,
	owners: preparedOwners,
}: checkRuntimeJobsFn.Props) => {
	if (runtime.jobs.length === 0 && runtime.jobQueue.length === 0) return [];
	const owners =
		preparedOwners?.runtime === runtime ? preparedOwners.byId : readJobOwnersFn(runtime);
	const firstJobs = new Map<string, JobSchema.Type>();
	const jobsByOwner = new Map<string, string[]>();
	const entriesByOwner = new Map<string, string[]>();
	for (const job of runtime.jobs) {
		if (!firstJobs.has(job.id)) firstJobs.set(job.id, job);
		const ids = jobsByOwner.get(job.ownerItemId);
		if (ids === undefined)
			jobsByOwner.set(job.ownerItemId, [
				job.id,
			]);
		else ids.push(job.id);
	}
	const duplicateIssues: DuplicateJobIdIssueSchema.Type[] = [];
	const ownerIssues: JobOwnerMissingIssueSchema.Type[] = [];
	const multipleIssues: JobOwnerMultipleActiveIssueSchema.Type[] = [];
	const lineIssues: JobLineMissingIssueSchema.Type[] = [];
	const queueIssues: JobQueueExceededIssueSchema.Type[] = [];
	const timeIssues: JobTimeInvalidIssueSchema.Type[] = [];
	const seen = new Set<string>();
	for (const entry of [
		...runtime.jobs,
		...runtime.jobQueue,
	]) {
		if (seen.has(entry.id))
			duplicateIssues.push({
				type: "job:id:duplicate",
				jobId: entry.id,
			});
		else seen.add(entry.id);
		const ids = entriesByOwner.get(entry.ownerItemId);
		if (ids === undefined)
			entriesByOwner.set(entry.ownerItemId, [
				entry.id,
			]);
		else ids.push(entry.id);
		// Malformed duplicate IDs still resolve the first Job occurrence, preserving diagnostics.
		const job = firstJobs.get(entry.id);
		if (job !== undefined) {
			let reason: JobTimeInvalidIssueSchema.Type["reason"] | undefined;
			if (!TimeSchema.safeParse(job.durationMs).success) reason = "invalid-duration";
			else if (!TimeSchema.safeParse(job.remainingMs).success) reason = "invalid-remaining";
			else if (job.remainingMs > job.durationMs) reason = "remaining-exceeds-duration";
			if (reason !== undefined)
				timeIssues.push({
					type: "job:time-invalid",
					jobId: job.id,
					durationMs: readDiagnosticTimeFn(job.durationMs),
					remainingMs: readDiagnosticTimeFn(job.remainingMs),
					reason,
				});
		}
		const owner = owners.get(entry.ownerItemId);
		if (owner === undefined) {
			ownerIssues.push({
				type: "job:owner-missing",
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
			});
			continue;
		}
		if (
			readProductionLineFn({
				item: owner.item,
				productionUid: entry.productionUid,
			}) === undefined
		)
			lineIssues.push({
				type: "job:line-missing",
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
				productionUid: entry.productionUid,
			});
	}
	for (const [ownerItemId, jobIds] of jobsByOwner)
		if (jobIds.length > 1)
			multipleIssues.push({
				type: "job:owner:multiple-active",
				ownerItemId,
				jobIds,
			});
	for (const [ownerItemId, jobIds] of entriesByOwner) {
		const owner = owners.get(ownerItemId);
		if (owner === undefined) continue;
		const maxQueueSize = readItemQueueSizeFn({
			item: owner.item,
		});
		if (maxQueueSize !== undefined && jobIds.length > maxQueueSize)
			queueIssues.push({
				type: "job:queue-exceeded",
				ownerItemId,
				jobIds,
				maxQueueSize,
				queueSize: jobIds.length,
			});
	}
	return [
		...duplicateIssues,
		...ownerIssues,
		...multipleIssues,
		...lineIssues,
		...queueIssues,
		...timeIssues,
	];
};
