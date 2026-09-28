import { Option } from "effect";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { DuplicateJobIdIssueSchema } from "~/production-job/schema/DuplicateJobIdIssueSchema";
import type { JobLineMissingIssueSchema } from "~/production-job/schema/JobLineMissingIssueSchema";
import type { JobTerminalCauseInvalidIssueSchema } from "~/production-job/schema/JobTerminalCauseInvalidIssueSchema";
import type { JobOwnerMissingIssueSchema } from "~/production-job/schema/JobOwnerMissingIssueSchema";
import type { JobOwnerMultipleActiveIssueSchema } from "~/production-job/schema/JobOwnerMultipleActiveIssueSchema";
import type { JobOwnerNotOnGridIssueSchema } from "~/production-job/schema/JobOwnerNotOnGridIssueSchema";
import type { JobDetachedOwnerInvalidIssueSchema } from "~/production-job/schema/JobDetachedOwnerInvalidIssueSchema";
import type { JobQueueExceededIssueSchema } from "~/production-job/schema/JobQueueExceededIssueSchema";
import type { JobConsumedMaterialStateIssueSchema } from "~/production-job/schema/JobConsumedMaterialStateIssueSchema";
import type { JobMaterialInputIssueSchema } from "~/production-job/schema/JobMaterialInputIssueSchema";
import type { JobMaterialOrphanIssueSchema } from "~/production-job/schema/JobMaterialOrphanIssueSchema";
import type { JobTimeInvalidIssueSchema } from "~/production-job/schema/JobTimeInvalidIssueSchema";
import { readItemQueueSizeFn } from "~/production-job/fn/readItemQueueSizeFn";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { JobRuntimeItemSchema } from "~/game-runtime/schema/JobRuntimeItemSchema";
import { readRuntimeItemOwnedStateFn } from "~/game-runtime/fn/readRuntimeItemOwnedStateFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";
import { TypeSchema as InputTypeSchema } from "~/production-input/schema/TypeSchema";

export namespace checkRuntimeJobsFn {
	export interface Props {
		runtime: RuntimeSchema.Type;
	}
}

const readJobEntryIssuesFn = (
	runtime: RuntimeSchema.Type,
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

		const job = runtime.jobs.find((candidate) => candidate.id === entry.id);
		if (job !== undefined && job.remainingMs > job.durationMs) {
			timeIssues.push({
				jobId: job.id,
				durationMs: job.durationMs,
				remainingMs: job.remainingMs,
				type: RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
			});
		}
		const owner = runtime.items.find((item) => item.id === entry.ownerItemId);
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
			!(owner.location.scope === LocationScopeEnumSchema.enum.Terminal && job !== undefined)
		)
			ownerGridIssues.push({
				jobId: entry.id,
				ownerItemId: owner.id,
				location: owner.location,
				type: RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			});
		const line = readItemLineFn({
			item: owner.item,
			lineUid: entry.lineUid,
		});
		if (line === undefined)
			lineIssues.push({
				jobId: entry.id,
				ownerItemId: entry.ownerItemId,
				lineUid: entry.lineUid,
				type: RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
			});
		else {
			const expectedCause =
				line.trigger === "item-termination" ? line.terminationCause : undefined;
			const selfDepletingJob =
				job !== undefined &&
				line.trigger !== "item-termination" &&
				job.terminalCause === "depleted" &&
				readItemTerminalStateFn(owner)?.cause === "depleted";
			if (entry.terminalCause !== expectedCause && !selfDepletingJob)
				terminalCauseIssues.push({
					jobId: entry.id,
					ownerItemId: entry.ownerItemId,
					lineUid: entry.lineUid,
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
): JobConsumedMaterialStateIssueSchema.Type[] => {
	const issues: JobConsumedMaterialStateIssueSchema.Type[] = [];
	const consumedItems = runtime.items.filter(
		(item): item is JobRuntimeItemSchema.Type =>
			item.location.scope === LocationScopeEnumSchema.enum.Job,
	);
	for (const item of consumedItems) {
		const owned = readRuntimeItemOwnedStateFn({
			ownerItemId: item.id,
			runtime,
		});
		if (
			owned.inputItems.length === 0 &&
			owned.jobs.length === 0 &&
			owned.jobItems.length === 0 &&
			owned.queue.length === 0
		) {
			continue;
		}
		issues.push({
			itemId: item.id,
			jobId: item.location.jobId,
			ownedItemIds: [
				...owned.inputItems.map((ownedItem) => ownedItem.id),
				...owned.jobItems.map((ownedItem) => ownedItem.id),
			],
			ownedJobIds: owned.jobs.map((job) => job.id),
			requestIds: owned.queue.map((request) => request.id),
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
	} = readJobEntryIssuesFn(runtime, entries);

	for (const ownerItemId of new Set(runtime.jobs.map((job) => job.ownerItemId))) {
		const jobIds = runtime.jobs
			.filter((job) => job.ownerItemId === ownerItemId)
			.map((job) => job.id);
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
		const jobs = runtime.jobs.filter((job) => job.ownerItemId === item.id);
		const requests = queue.filter((request) => request.ownerItemId === item.id);
		const line =
			jobs.length === 1
				? readItemLineFn({
						item: item.item,
						lineUid: jobs[0]!.lineUid,
					})
				: undefined;
		const hasOrdinaryJobLine = line !== undefined && line.trigger !== "item-termination";
		if (
			jobs.length === 1 &&
			requests.length === 0 &&
			hasOrdinaryJobLine &&
			readItemTerminalStateFn(item) !== undefined
		)
			continue;
		detachedOwnerIssues.push({
			itemId: item.id,
			jobIds: jobs.map((job) => job.id),
			requestIds: requests.map((request) => request.id),
			type: RuntimeCheckIssueEnumSchema.enum.JobDetachedOwnerInvalid,
		});
	}

	for (const ownerItemId of new Set(entries.map((entry) => entry.ownerItemId))) {
		const owner = runtime.items.find((item) => item.id === ownerItemId);
		if (owner === undefined) continue;
		const maxQueueSize = readItemQueueSizeFn({
			item: owner.item,
		});
		if (maxQueueSize === undefined) continue;
		const ids = entries
			.filter((entry) => entry.ownerItemId === ownerItemId)
			.map((entry) => entry.id);
		const hasQueuedTerminalLine = queue.some((request) => {
			if (request.ownerItemId !== ownerItemId) return false;
			return owner.item.lines.some(
				(line) => line.uid === request.lineUid && line.trigger === "item-termination",
			);
		});
		const terminalSlot =
			hasQueuedTerminalLine && runtime.jobs.some((job) => job.ownerItemId === ownerItemId)
				? 1
				: 0;
		if (ids.length > maxQueueSize + terminalSlot)
			queueIssues.push({
				ownerItemId,
				jobIds: ids,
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
		const job = runtime.jobs.find((candidate) => candidate.id === location.jobId);
		if (job === undefined) {
			materialOrphanIssues.push({
				itemId: item.id,
				jobId: location.jobId,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.JobMaterialOrphan,
			});
			continue;
		}
		const owner = runtime.items.find((candidate) => candidate.id === job.ownerItemId);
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

	const consumedStateIssues = readConsumedMaterialStateIssuesFn(runtime);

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
