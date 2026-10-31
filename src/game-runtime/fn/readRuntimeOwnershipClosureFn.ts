import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";

/** Follows dormant predecessors, inputs and jobs, then each job's committed material. */
export const readRuntimeOwnershipClosureFn = ({
	rootItemIds,
	items,
	jobs,
}: {
	readonly rootItemIds: ReadonlySet<IdSchema.Type>;
	readonly items: readonly RuntimeItemSchema.Type[];
	readonly jobs: readonly JobSchema.Type[];
}) => {
	const ownerItemIds = new Set(rootItemIds);
	const inputItemIds = new Set<IdSchema.Type>();
	const stackItemIds = new Set<IdSchema.Type>();
	const jobIds = new Set<IdSchema.Type>();
	const jobItemIds = new Set<IdSchema.Type>();

	let changed = true;
	while (changed) {
		changed = false;
		for (const item of items) {
			const location = item.location;
			if (location.scope !== "input" && location.scope !== "stack") continue;
			const ownedIds = location.scope === "input" ? inputItemIds : stackItemIds;
			if (!ownerItemIds.has(location.ownerItemId) || ownedIds.has(item.id)) continue;
			ownedIds.add(item.id);
			ownerItemIds.add(item.id);
			changed = true;
		}
		for (const job of jobs) {
			if (ownerItemIds.has(job.ownerItemId) && !jobIds.has(job.id)) {
				jobIds.add(job.id);
				changed = true;
			}
		}
		if (jobIds.size === 0) continue;
		for (const item of items) {
			const location = item.location;
			if (location.scope !== "job" && location.scope !== "reserved") continue;
			if (jobIds.has(location.jobId) && !jobItemIds.has(item.id)) {
				jobItemIds.add(item.id);
				ownerItemIds.add(item.id);
				changed = true;
			}
		}
	}
	return {
		ownerItemIds,
		inputItemIds,
		stackItemIds,
		jobIds,
		jobItemIds,
	};
};
