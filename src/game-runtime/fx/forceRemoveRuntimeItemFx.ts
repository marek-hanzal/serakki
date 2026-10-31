import { Effect } from "effect";

import type { EngineFact } from "~/game-event/type/EngineFact";
import { discardRuntimeItemTreeFx } from "~/game-runtime/fx/discardRuntimeItemTreeFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { placeRuntimeItemBestEffortFx } from "~/item-placement/fx/placeRuntimeItemBestEffortFx";
import { placeRuntimeItemFx } from "~/item-placement/fx/placeRuntimeItemFx";
import { releaseOwnerInputsFx } from "~/production-input/fx/releaseOwnerInputsFx";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";

export namespace forceRemoveRuntimeItemFx {
	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Completion can detach a Job before its reservations leave that captured ownership. */
		readonly ownershipRuntime?: RuntimeSchema.Type;
		readonly overflow?: "discard";
	}

	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly facts: readonly EngineFact[];
	}
}

/** Cancels work, frees the exact identity, then returns reservations before buffers.
 * Returns are strict unless the caller explicitly admits capacity loss. Nothing publishes here. */
export const forceRemoveRuntimeItemFx = Effect.fn("forceRemoveRuntimeItemFx")(function* ({
	item,
	origin,
	runtime,
	ownershipRuntime = runtime,
	overflow,
}: forceRemoveRuntimeItemFx.Props) {
	const jobs = runtime.jobs.filter((job) => job.ownerItemId === item.id);
	const jobIds = new Set([
		...ownershipRuntime.jobs.filter((job) => job.ownerItemId === item.id).map((job) => job.id),
		...jobs.map((job) => job.id),
	]);
	const consumed = runtime.items.filter(
		(candidate) => candidate.location.scope === "job" && jobIds.has(candidate.location.jobId),
	);
	const reservations = runtime.items.filter(
		(candidate) =>
			candidate.location.scope === "reserved" && jobIds.has(candidate.location.jobId),
	);
	const facts: EngineFact[] = jobs.map((job) => ({
		type: "job:aborted",
		space: origin.space,
		jobId: job.id,
		ownerItemId: item.id,
		itemUid: item.item.uid,
		executionUid: job.executionUid,
		reason: "owner-removed",
	}));
	let draft: RuntimeSchema.Type = {
		...runtime,
		jobs: runtime.jobs.filter((job) => !jobIds.has(job.id)),
		jobQueue: runtime.jobQueue.filter((request) => request.ownerItemId !== item.id),
	};
	for (const consumedItem of consumed) {
		if (!draft.items.some((candidate) => candidate.id === consumedItem.id)) continue;
		const discarded = yield* discardRuntimeItemTreeFx({
			ownershipRuntime,
			item: consumedItem,
			space: origin.space,
			ownerItemId: item.id,
			source: "consumed-input",
			reason: "job-aborted",
			runtime: draft,
		});
		draft = discarded.runtime;
		facts.push(...discarded.events);
	}
	const removed = yield* removeRuntimeItemIdentityFx({
		ownershipRuntime,
		item,
		runtime: draft,
	});
	draft = removed.runtime;
	facts.push(...removed.events);
	for (const reservation of reservations) {
		if (!draft.items.some((candidate) => candidate.id === reservation.id)) continue;
		const placed = yield* overflow === "discard"
			? placeRuntimeItemBestEffortFx({
					itemId: reservation.id,
					origin,
					originItemId: item.id,
					source: "reservation",
					runtime: draft,
				})
			: placeRuntimeItemFx({
					itemId: reservation.id,
					origin,
					originItemId: item.id,
					runtime: draft,
				});
		draft = placed.runtime;
		facts.push(...placed.events);
	}
	if (
		(item.location.scope === "job" || item.location.scope === "reserved") &&
		draft.jobs.some(
			(job) =>
				(item.location.scope === "job" || item.location.scope === "reserved") &&
				job.id === item.location.jobId,
		)
	) {
		const reconciled = yield* abortJobRuntimeFx({
			reason: "material-removed",
			jobId: item.location.jobId,
			runtime: draft,
			overflow,
		});
		draft = reconciled.runtime;
		facts.push(...reconciled.facts);
	}
	const released = yield* releaseOwnerInputsFx({
		owner: item,
		origin,
		overflow,
		runtime: draft,
	});
	draft = released.runtime;
	facts.push(...released.events);
	return {
		runtime: draft,
		facts,
	} satisfies forceRemoveRuntimeItemFx.Result;
});
