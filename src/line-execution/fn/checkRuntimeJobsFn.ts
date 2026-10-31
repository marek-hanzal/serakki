import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { isTerminalJobFn } from "~/line-execution/fn/isTerminalJobFn";
import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { Option } from "effect";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { DuplicateJobIdIssueSchema } from "~/line-execution/schema/DuplicateJobIdIssueSchema";
import type { JobLineMissingIssueSchema } from "~/line-execution/schema/JobLineMissingIssueSchema";
import type { JobTerminalCauseInvalidIssueSchema } from "~/line-execution/schema/JobTerminalCauseInvalidIssueSchema";
import type { JobOwnerMissingIssueSchema } from "~/line-execution/schema/JobOwnerMissingIssueSchema";
import type { JobOwnerMultipleActiveIssueSchema } from "~/line-execution/schema/JobOwnerMultipleActiveIssueSchema";
import type { JobOwnerNotOnGridIssueSchema } from "~/line-execution/schema/JobOwnerNotOnGridIssueSchema";
import type { JobDetachedOwnerInvalidIssueSchema } from "~/line-execution/schema/JobDetachedOwnerInvalidIssueSchema";
import type { JobQueueExceededIssueSchema } from "~/line-execution/schema/JobQueueExceededIssueSchema";
import type { JobConsumedMaterialStateIssueSchema } from "~/line-execution/schema/JobConsumedMaterialStateIssueSchema";
import type { JobMaterialInputIssueSchema } from "~/line-execution/schema/JobMaterialInputIssueSchema";
import type { JobMaterialOrphanIssueSchema } from "~/line-execution/schema/JobMaterialOrphanIssueSchema";
import type { JobTimeInvalidIssueSchema } from "~/line-execution/schema/JobTimeInvalidIssueSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { readItemQueueSizeFn } from "~/line-execution/fn/readItemQueueSizeFn";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import type { JobQueueRequestSchema } from "~/line-execution/schema/JobQueueRequestSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";
import { TypeSchema as InputTypeSchema } from "~/production-input/schema/TypeSchema";

export namespace checkRuntimeJobsFn {
	export interface Props {
		runtime: RuntimeSchema.Type;
	}
}

interface Indexed<Value> {
	readonly value: Value;
	readonly position: number;
}

interface JobCheckIndex {
	readonly itemsById: ReadonlyMap<IdSchema.Type, readonly Indexed<RuntimeItemSchema.Type>[]>;
	readonly jobsById: ReadonlyMap<IdSchema.Type, readonly Indexed<JobSchema.Type>[]>;
	readonly jobsByOwner: ReadonlyMap<IdSchema.Type, readonly Indexed<JobSchema.Type>[]>;
	readonly requestsByOwner: ReadonlyMap<
		IdSchema.Type,
		readonly Indexed<JobQueueRequestSchema.Type>[]
	>;
	readonly entryIdsByOwner: ReadonlyMap<IdSchema.Type, readonly IdSchema.Type[]>;
	readonly inputsByOwner: ReadonlyMap<IdSchema.Type, readonly Indexed<RuntimeItemSchema.Type>[]>;
	readonly stackByOwner: ReadonlyMap<IdSchema.Type, readonly Indexed<RuntimeItemSchema.Type>[]>;
	readonly materialsByJob: ReadonlyMap<IdSchema.Type, readonly Indexed<RuntimeItemSchema.Type>[]>;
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

const indexRuntimeJobsFn = (runtime: RuntimeSchema.Type): JobCheckIndex => {
	const itemsById = new Map<IdSchema.Type, Indexed<RuntimeItemSchema.Type>[]>();
	const jobsById = new Map<IdSchema.Type, Indexed<JobSchema.Type>[]>();
	const jobsByOwner = new Map<IdSchema.Type, Indexed<JobSchema.Type>[]>();
	const requestsByOwner = new Map<IdSchema.Type, Indexed<JobQueueRequestSchema.Type>[]>();
	const entryIdsByOwner = new Map<IdSchema.Type, IdSchema.Type[]>();
	const inputsByOwner = new Map<IdSchema.Type, Indexed<RuntimeItemSchema.Type>[]>();
	const stackByOwner = new Map<IdSchema.Type, Indexed<RuntimeItemSchema.Type>[]>();
	const materialsByJob = new Map<IdSchema.Type, Indexed<RuntimeItemSchema.Type>[]>();
	for (const [position, item] of runtime.items.entries()) {
		const indexed = {
			value: item,
			position,
		};
		appendBucketFn(itemsById, item.id, indexed);
		const location = item.location;
		if (location.scope === LocationScopeEnumSchema.enum.Input)
			appendBucketFn(inputsByOwner, location.ownerItemId, indexed);
		if (location.scope === "stack") appendBucketFn(stackByOwner, location.ownerItemId, indexed);
		if (
			location.scope === LocationScopeEnumSchema.enum.Job ||
			location.scope === LocationScopeEnumSchema.enum.Reserved
		)
			appendBucketFn(materialsByJob, location.jobId, indexed);
	}
	for (const [position, job] of runtime.jobs.entries()) {
		const indexed = {
			value: job,
			position,
		};
		appendBucketFn(jobsById, job.id, indexed);
		appendBucketFn(jobsByOwner, job.ownerItemId, indexed);
		appendBucketFn(entryIdsByOwner, job.ownerItemId, job.id);
	}
	for (const [position, request] of runtime.jobQueue.entries()) {
		appendBucketFn(requestsByOwner, request.ownerItemId, {
			value: request,
			position,
		});
		appendBucketFn(entryIdsByOwner, request.ownerItemId, request.id);
	}
	return {
		itemsById,
		jobsById,
		jobsByOwner,
		requestsByOwner,
		entryIdsByOwner,
		inputsByOwner,
		stackByOwner,
		materialsByJob,
	};
};

const readIndexedValuesFn = <Value>(
	buckets: ReadonlyMap<IdSchema.Type, readonly Indexed<Value>[]>,
	ids: ReadonlySet<IdSchema.Type>,
) =>
	Array.from(ids)
		.flatMap((id) => buckets.get(id) ?? [])
		.sort((left, right) => left.position - right.position)
		.map((indexed) => indexed.value);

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

/** Busy forms may sleep below a Board top, but cannot enter another owner's material tree. */
const readSleepingOwnerAdmissibleFn = (owner: RuntimeItemSchema.Type, index: JobCheckIndex) => {
	if (owner.location.scope !== "stack") return false;
	const seen = new Set<IdSchema.Type>();
	let current: RuntimeItemSchema.Type | undefined = owner;
	while (current?.location.scope === "stack" && !seen.has(current.id)) {
		seen.add(current.id);
		current = index.itemsById.get(current.location.ownerItemId)?.[0]?.value;
	}
	return (
		current !== undefined &&
		(current.location.scope === "board" || current.location.scope === "terminal")
	);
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
	const terminalCauseIssues: JobTerminalCauseInvalidIssueSchema.Type[] = [];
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
		const job = index.jobsById.get(entry.id)?.[0]?.value;
		if (job !== undefined) {
			const timeIssue = readJobTimeIssueFn(job);
			if (timeIssue !== undefined) timeIssues.push(timeIssue);
		}
		const owner = index.itemsById.get(entry.ownerItemId)?.[0]?.value;
		if (owner === undefined) {
			ownerIssues.push({
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
			});
			continue;
		}
		if (
			Option.isNone(narrowBoardRuntimeItemFn(owner)) &&
			!readSleepingOwnerAdmissibleFn(owner, index) &&
			!(owner.location.scope === LocationScopeEnumSchema.enum.Terminal && job !== undefined)
		)
			ownerGridIssues.push({
				jobId: entry.id,
				ownerItemId: owner.id,
				location: owner.location,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			});
		const execution =
			job === undefined
				? readItemLineExecutionFn({
						item: owner.item,
						executionUid: entry.executionUid,
					})
				: undefined;
		const line =
			job === undefined
				? execution
				: readItemLineFn({
						item: owner.item,
						lineUid: job.lineUid,
					});
		if (line === undefined)
			lineIssues.push({
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
				executionUid: entry.executionUid,
				type: RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
			});
		else {
			const expectedCause =
				job === undefined
					? execution?.terminationCause
					: isTerminalJobFn(job)
						? job.executionUid ===
							readLineExecutionUidFn({
								type: "lifetime",
								uid: job.lineUid,
							})
							? ("expired" as const)
							: ("depleted" as const)
						: undefined;
			const selfDepletingJob =
				job !== undefined &&
				!isTerminalJobFn(job) &&
				job.terminalCause === "depleted" &&
				readItemTerminalStateFn(owner)?.cause === "depleted";
			if (entry.terminalCause !== expectedCause && !selfDepletingJob)
				terminalCauseIssues.push({
					jobId: entry.id,
					ownerItemId: entry.ownerItemId,
					executionUid: entry.executionUid,
					expectedCause,
					actualCause: entry.terminalCause,
					type: RuntimeCheckIssueEnumSchema.enum.JobTerminalCauseInvalid,
				});
		}
	}
	return {
		duplicateIssues,
		ownerIssues,
		lineIssues,
		terminalCauseIssues,
		ownerGridIssues,
		timeIssues,
	};
};

const readConsumedMaterialStateIssuesFn = (
	runtime: RuntimeSchema.Type,
	index: JobCheckIndex,
): JobConsumedMaterialStateIssueSchema.Type[] => {
	const issues: JobConsumedMaterialStateIssueSchema.Type[] = [];
	for (const item of runtime.items) {
		if (item.location.scope !== LocationScopeEnumSchema.enum.Job) continue;
		const ownerItemIds = new Set([
			item.id,
		]);
		const inputItemIds = new Set<IdSchema.Type>();
		const stackItemIds = new Set<IdSchema.Type>();
		const jobIds = new Set<IdSchema.Type>();
		const jobItemIds = new Set<IdSchema.Type>();
		// Set iteration visits newly discovered owners once, including malformed cycles.
		for (const ownerItemId of ownerItemIds) {
			for (const { value: predecessor } of index.stackByOwner.get(ownerItemId) ?? []) {
				stackItemIds.add(predecessor.id);
				ownerItemIds.add(predecessor.id);
			}
			for (const { value: input } of index.inputsByOwner.get(ownerItemId) ?? []) {
				inputItemIds.add(input.id);
				ownerItemIds.add(input.id);
			}
			for (const { value: job } of index.jobsByOwner.get(ownerItemId) ?? []) {
				if (jobIds.has(job.id)) continue;
				jobIds.add(job.id);
				for (const { value: material } of index.materialsByJob.get(job.id) ?? []) {
					jobItemIds.add(material.id);
					ownerItemIds.add(material.id);
				}
			}
		}
		const requests = readIndexedValuesFn(index.requestsByOwner, ownerItemIds);
		if (
			inputItemIds.size === 0 &&
			stackItemIds.size === 0 &&
			jobIds.size === 0 &&
			jobItemIds.size === 0 &&
			requests.length === 0
		)
			continue;
		issues.push({
			itemId: item.id,
			jobId: item.location.jobId,
			ownedItemIds: [
				...readIndexedValuesFn(index.itemsById, stackItemIds).map(
					(ownedItem) => ownedItem.id,
				),
				...readIndexedValuesFn(index.itemsById, inputItemIds).map(
					(ownedItem) => ownedItem.id,
				),
				...readIndexedValuesFn(index.itemsById, jobItemIds).map(
					(ownedItem) => ownedItem.id,
				),
			],
			ownedJobIds: readIndexedValuesFn(index.jobsById, jobIds).map((job) => job.id),
			requestIds: requests.map((request) => request.id),
			type: RuntimeCheckIssueEnumSchema.enum.JobConsumedMaterialState,
		});
	}
	return issues;
};

/** Reports invalid active jobs, queued start requests, and job-owned materials. */
export const checkRuntimeJobsFn = ({ runtime }: checkRuntimeJobsFn.Props) => {
	const multipleActiveIssues: JobOwnerMultipleActiveIssueSchema.Type[] = [];
	const detachedOwnerIssues: JobDetachedOwnerInvalidIssueSchema.Type[] = [];
	const queueIssues: JobQueueExceededIssueSchema.Type[] = [];
	const materialOrphanIssues: JobMaterialOrphanIssueSchema.Type[] = [];
	const materialInputIssues: JobMaterialInputIssueSchema.Type[] = [];
	const queue = runtime.jobQueue;
	const index = indexRuntimeJobsFn(runtime);
	const entries = [
		...runtime.jobs,
		...queue,
	];
	const {
		duplicateIssues,
		ownerIssues,
		lineIssues,
		terminalCauseIssues,
		ownerGridIssues,
		timeIssues,
	} = readJobEntryIssuesFn(index, entries);

	for (const [ownerItemId, jobs] of index.jobsByOwner) {
		const jobIds = jobs.map(({ value: job }) => job.id);
		if (jobIds.length > 1) {
			multipleActiveIssues.push({
				ownerItemId,
				jobIds,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerMultipleActive,
			});
		}
	}
	for (const item of runtime.items) {
		if (item.location.scope !== LocationScopeEnumSchema.enum.Terminal) continue;
		const jobs = index.jobsByOwner.get(item.id) ?? [];
		const requests = index.requestsByOwner.get(item.id) ?? [];
		const line =
			jobs.length === 1
				? readItemLineFn({
						item: item.item,
						lineUid: jobs[0]!.value.lineUid,
					})
				: undefined;
		const hasOrdinaryJobLine =
			line !== undefined && jobs[0] !== undefined && !isTerminalJobFn(jobs[0].value);
		if (
			jobs.length === 1 &&
			requests.length === 0 &&
			hasOrdinaryJobLine &&
			readItemTerminalStateFn(item) !== undefined
		)
			continue;
		detachedOwnerIssues.push({
			itemId: item.id,
			jobIds: jobs.map(({ value: job }) => job.id),
			requestIds: requests.map(({ value: request }) => request.id),
			type: RuntimeCheckIssueEnumSchema.enum.JobDetachedOwnerInvalid,
		});
	}

	for (const [ownerItemId, ids] of index.entryIdsByOwner) {
		const owner = index.itemsById.get(ownerItemId)?.[0]?.value;
		if (owner === undefined) continue;
		const maxQueueSize = readItemQueueSizeFn({
			item: owner.item,
		});
		if (maxQueueSize === undefined) continue;
		const hasQueuedTerminalLine = (index.requestsByOwner.get(ownerItemId) ?? []).some(
			({ value: request }) => {
				return (
					readItemLineExecutionFn({
						item: owner.item,
						executionUid: request.executionUid,
					})?.trigger === "item-termination"
				);
			},
		);
		const terminalSlot = hasQueuedTerminalLine && index.jobsByOwner.has(ownerItemId) ? 1 : 0;
		if (ids.length > maxQueueSize + terminalSlot)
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

	for (const item of runtime.items) {
		if (
			item.location.scope !== LocationScopeEnumSchema.enum.Job &&
			item.location.scope !== LocationScopeEnumSchema.enum.Reserved
		)
			continue;
		const location = item.location;
		const job = index.jobsById.get(location.jobId)?.[0]?.value;
		if (job === undefined) {
			materialOrphanIssues.push({
				itemId: item.id,
				jobId: location.jobId,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialOrphan,
			});
			continue;
		}
		const owner = index.itemsById.get(job.ownerItemId)?.[0]?.value;
		if (owner === undefined) continue;
		const line = readItemLineFn({
			item: owner.item,
			lineUid: job.lineUid,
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
		}
	}

	const consumedStateIssues = readConsumedMaterialStateIssuesFn(runtime, index);

	return [
		...duplicateIssues,
		...ownerIssues,
		...multipleActiveIssues,
		...ownerGridIssues,
		...detachedOwnerIssues,
		...lineIssues,
		...terminalCauseIssues,
		...queueIssues,
		...timeIssues,
		...materialOrphanIssues,
		...materialInputIssues,
		...consumedStateIssues,
	];
};
