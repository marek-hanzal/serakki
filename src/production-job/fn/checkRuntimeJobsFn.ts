import { Option } from "effect";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { DuplicateJobIdIssueSchema } from "~/production-job/schema/DuplicateJobIdIssueSchema";
import type { JobLineMissingIssueSchema } from "~/production-job/schema/JobLineMissingIssueSchema";
import type { JobOwnerMissingIssueSchema } from "~/production-job/schema/JobOwnerMissingIssueSchema";
import type { JobOwnerMultipleActiveIssueSchema } from "~/production-job/schema/JobOwnerMultipleActiveIssueSchema";
import type { JobOwnerNotOnGridIssueSchema } from "~/production-job/schema/JobOwnerNotOnGridIssueSchema";
import type { JobQueueExceededIssueSchema } from "~/production-job/schema/JobQueueExceededIssueSchema";
import type { JobMaterialInputIssueSchema } from "~/production-job/schema/JobMaterialInputIssueSchema";
import type { JobMaterialQuantityIssueSchema } from "~/production-job/schema/JobMaterialQuantityIssueSchema";
import type { JobMaterialOrphanIssueSchema } from "~/production-job/schema/JobMaterialOrphanIssueSchema";
import type { JobTimeInvalidIssueSchema } from "~/production-job/schema/JobTimeInvalidIssueSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { readItemQueueSizeFn } from "~/production-job/fn/readItemQueueSizeFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeValidationItems } from "~/game-runtime/type/RuntimeValidationItems";
import { indexRuntimeValidationItemsFn } from "~/game-runtime/fn/indexRuntimeValidationItemsFn";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { TypeSchema as InputTypeSchema } from "~/production-input/schema/TypeSchema";

export namespace checkRuntimeJobsFn {
	export interface Props {
		runtime: RuntimeSchema.Type;
		readonly itemIndex?: RuntimeValidationItems;
	}
}

interface JobCheckIndex {
	readonly itemIndex: RuntimeValidationItems;
	readonly jobsById: ReadonlyMap<IdSchema.Type, readonly JobSchema.Type[]>;
	readonly jobsByOwner: ReadonlyMap<IdSchema.Type, readonly JobSchema.Type[]>;
	readonly entryIdsByOwner: ReadonlyMap<IdSchema.Type, readonly IdSchema.Type[]>;
	readonly materialsByJob: ReadonlyMap<IdSchema.Type, readonly RuntimeItemSchema.Type[]>;
}

// Only the caller's fresh pass-scoped scratch maps reach this helper.
const appendBucketFn = <Value>(
	buckets: Map<IdSchema.Type, Value[]>,
	id: IdSchema.Type,
	value: Value,
) => {
	const bucket = buckets.get(id);
	if (bucket === undefined)
		buckets.set(id, [
			value,
		]);
	else bucket.push(value);
};

const indexRuntimeJobsFn = (
	runtime: RuntimeSchema.Type,
	itemIndex: RuntimeValidationItems,
): JobCheckIndex => {
	const jobsById = new Map<IdSchema.Type, JobSchema.Type[]>();
	const jobsByOwner = new Map<IdSchema.Type, JobSchema.Type[]>();
	const entryIdsByOwner = new Map<IdSchema.Type, IdSchema.Type[]>();
	const materialsByJob = new Map<IdSchema.Type, RuntimeItemSchema.Type[]>();
	for (const item of itemIndex.materials) {
		const location = item.location;
		if (location.scope === LocationScopeEnumSchema.enum.Reserved)
			appendBucketFn(materialsByJob, location.jobId, item);
	}
	for (const job of runtime.jobs) {
		appendBucketFn(jobsById, job.id, job);
		appendBucketFn(jobsByOwner, job.ownerItemId, job);
		appendBucketFn(entryIdsByOwner, job.ownerItemId, job.id);
	}
	for (const request of runtime.jobQueue) {
		appendBucketFn(entryIdsByOwner, request.ownerItemId, request.id);
	}
	return {
		itemIndex,
		jobsById,
		jobsByOwner,
		entryIdsByOwner,
		materialsByJob,
	};
};

const readDiagnosticTimeFn = (value: number): JobTimeInvalidIssueSchema.Type["durationMs"] => {
	if (Number.isFinite(value)) return value;
	if (Number.isNaN(value)) return "NaN";
	return value > 0 ? "Infinity" : "-Infinity";
};

const readJobTimeIssueFn = (job: JobSchema.Type) => {
	let reason: JobTimeInvalidIssueSchema.Type["reason"];
	if (!TimeSchema.safeParse(job.durationMs).success) reason = "invalid-duration";
	else if (!TimeSchema.safeParse(job.remainingMs).success) reason = "invalid-remaining";
	else if (job.remainingMs > job.durationMs) reason = "remaining-exceeds-duration";
	else return undefined;
	return {
		jobId: job.id,
		durationMs: readDiagnosticTimeFn(job.durationMs),
		remainingMs: readDiagnosticTimeFn(job.remainingMs),
		reason,
		type: RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
	} satisfies JobTimeInvalidIssueSchema.Type;
};

const readJobEntryIssuesFn = (
	index: JobCheckIndex,
	entries: ReadonlyArray<
		RuntimeSchema.Type["jobs"][number] | RuntimeSchema.Type["jobQueue"][number]
	>,
) => {
	const duplicateIssues: DuplicateJobIdIssueSchema.Type[] = [];
	const ownerIssues: JobOwnerMissingIssueSchema.Type[] = [];
	const lineIssues: JobLineMissingIssueSchema.Type[] = [];
	const ownerGridIssues: JobOwnerNotOnGridIssueSchema.Type[] = [];
	const timeIssues: JobTimeInvalidIssueSchema.Type[] = [];
	const seenIds = new Set<IdSchema.Type>();

	for (const entry of entries) {
		if (seenIds.has(entry.id))
			duplicateIssues.push({
				jobId: entry.id,
				type: RuntimeCheckIssueEnumSchema.enum.DuplicateJobId,
			});
		else seenIds.add(entry.id);

		// Duplicate diagnostics still resolve the first occurrence, as Array.find did.
		const job = index.jobsById.get(entry.id)?.[0];
		if (job !== undefined) {
			const timeIssue = readJobTimeIssueFn(job);
			if (timeIssue !== undefined) timeIssues.push(timeIssue);
		}
		const owner = index.itemIndex.byId?.get(entry.ownerItemId);
		if (owner === undefined) {
			ownerIssues.push({
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
			});
			continue;
		}
		if (Option.isNone(narrowBoardRuntimeItemFn(owner)))
			ownerGridIssues.push({
				jobId: entry.id,
				ownerItemId: owner.id,
				location: owner.location,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			});
		const execution = readItemLineUseFn({
			item: owner.item,
			executionUid: entry.executionUid,
		});
		if (execution?.type !== "production")
			lineIssues.push({
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
				executionUid: entry.executionUid,
				type: RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
			});
	}
	return {
		duplicateIssues,
		ownerIssues,
		lineIssues,
		ownerGridIssues,
		timeIssues,
	};
};

/** Only reservations remain live dependencies; Consume was paid at start. */
const readJobMaterialQuantityIssuesFn = (index: JobCheckIndex) => {
	const issues: JobMaterialQuantityIssueSchema.Type[] = [];
	for (const jobs of index.jobsById.values()) {
		const job = jobs[0];
		if (job === undefined) continue;
		const owner = index.itemIndex.byId?.get(job.ownerItemId);
		if (owner === undefined) continue;
		const line = readItemLineUseFn({
			item: owner.item,
			executionUid: job.executionUid,
		});
		if (line === undefined) continue;
		const quantityByInputIndex = new Map<number, number>();
		for (const material of index.materialsByJob.get(job.id) ?? []) {
			if (material.location.scope !== "reserved") continue;
			const { inputIndex } = material.location;
			quantityByInputIndex.set(inputIndex, (quantityByInputIndex.get(inputIndex) ?? 0) + 1);
		}
		for (const [inputIndex, input] of line.input.entries()) {
			if (input.type !== "materials" || input.mode !== "reserve") continue;
			const quantity = quantityByInputIndex.get(inputIndex) ?? 0;
			if (quantity === input.quantity) continue;
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
				jobId: job.id,
				ownerItemId: owner.id,
				inputIndex,
				quantity,
				required: input.quantity,
			});
		}
	}
	return issues;
};

/** Reports invalid active jobs, queued start requests, and job-owned materials. */
export const checkRuntimeJobsFn = ({ runtime, itemIndex }: checkRuntimeJobsFn.Props) => {
	const population =
		itemIndex?.runtime === runtime ? itemIndex : indexRuntimeValidationItemsFn(runtime);
	if (
		runtime.jobs.length === 0 &&
		runtime.jobQueue.length === 0 &&
		population.materials.length === 0
	)
		return [];
	const multipleActiveIssues: JobOwnerMultipleActiveIssueSchema.Type[] = [];
	const queueIssues: JobQueueExceededIssueSchema.Type[] = [];
	const materialOrphanIssues: JobMaterialOrphanIssueSchema.Type[] = [];
	const materialInputIssues: JobMaterialInputIssueSchema.Type[] = [];
	const queue = runtime.jobQueue;
	const index = indexRuntimeJobsFn(runtime, population);
	const entries = [
		...runtime.jobs,
		...queue,
	];
	const { duplicateIssues, ownerIssues, lineIssues, ownerGridIssues, timeIssues } =
		readJobEntryIssuesFn(index, entries);

	for (const [ownerItemId, jobs] of index.jobsByOwner) {
		const jobIds = jobs.map((job) => job.id);
		if (jobIds.length > 1) {
			multipleActiveIssues.push({
				ownerItemId,
				jobIds,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerMultipleActive,
			});
		}
	}
	for (const [ownerItemId, ids] of index.entryIdsByOwner) {
		const owner = population.byId?.get(ownerItemId);
		if (owner === undefined) continue;
		const maxQueueSize = readItemQueueSizeFn({
			item: owner.item,
		});
		if (maxQueueSize === undefined) continue;
		if (ids.length > maxQueueSize)
			queueIssues.push({
				ownerItemId,
				jobIds: [
					...ids,
				],
				maxQueueSize,
				queueSize: ids.length,
				type: RuntimeCheckIssueEnumSchema.enum.JobQueueExceeded,
			});
	}

	for (const item of population.materials) {
		if (item.location.scope !== LocationScopeEnumSchema.enum.Reserved) continue;
		const location = item.location;
		const job = index.jobsById.get(location.jobId)?.[0];
		if (job === undefined) {
			materialOrphanIssues.push({
				itemId: item.id,
				jobId: location.jobId,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialOrphan,
			});
			continue;
		}
		const owner = population.byId?.get(job.ownerItemId);
		if (owner === undefined) continue;
		const line = readItemLineUseFn({
			item: owner.item,
			executionUid: job.executionUid,
		});
		if (line === undefined) continue;
		const input = line.input[location.inputIndex];
		if (input === undefined || input.type !== InputTypeSchema.enum.Materials) {
			materialInputIssues.push({
				itemId: item.id,
				jobId: job.id,
				location,
				reason: "slot-invalid",
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			});
			continue;
		}
		// biome-ignore lint/plugin/review-if-heavy-block: Material diagnostics check scope, Job, owner, line, slot, and selector in order so each invalid state has its own issue.
		if (
			!matchesItemSelectorFn({
				item: item.item,
				selector: input.query.selector,
			})
		) {
			materialInputIssues.push({
				itemId: item.id,
				jobId: job.id,
				location,
				reason: "selector-mismatch",
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			});
			continue;
		}
		if (input.mode !== "reserve") {
			materialInputIssues.push({
				itemId: item.id,
				jobId: job.id,
				location,
				reason: "mode-mismatch",
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			});
		}
	}

	const materialQuantityIssues = readJobMaterialQuantityIssuesFn(index);

	return [
		...duplicateIssues,
		...ownerIssues,
		...multipleActiveIssues,
		...ownerGridIssues,
		...lineIssues,
		...queueIssues,
		...timeIssues,
		...materialOrphanIssues,
		...materialInputIssues,
		...materialQuantityIssues,
	];
};
