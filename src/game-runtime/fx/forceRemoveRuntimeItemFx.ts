import { Effect, Option } from "effect";
import { isMatching, P } from "ts-pattern";

import type { EngineFact } from "~/game-event/type/EngineFact";
import { discardRuntimeItemTreeFx } from "~/game-runtime/fx/discardRuntimeItemTreeFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { placeRuntimeItemFx } from "~/item-placement/fx/placeRuntimeItemFx";
import { releaseOwnerInputsFx } from "~/production-input/fx/releaseOwnerInputsFx";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { readEmptyLocationsFn } from "~/item-placement/fn/readEmptyLocationsFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { applyPlacementPlanFn } from "~/item-placement/fn/applyPlacementPlanFn";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

export namespace forceRemoveRuntimeItemFx {
	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Completion can detach a Job before its reservations leave that captured ownership. */
		readonly ownershipRuntime?: RuntimeSchema.Type;
		/** A hard replacement occupies the released cell before ordinary material returns. */
		readonly replacement?: BoardRuntimeItemSchema.Type;
	}

	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly facts: readonly EngineFact[];
	}
}

/** Cancels work, frees the exact identity, then returns reservations before buffers.
 * Returns require complete capacity. Nothing publishes here. */
export const forceRemoveRuntimeItemFx = Effect.fnUntraced(function* ({
	item,
	origin,
	runtime,
	ownershipRuntime = runtime,
	replacement,
}: forceRemoveRuntimeItemFx.Props) {
	const jobs = runtime.jobs.filter((job) => job.ownerItemId === item.id);
	const jobIds = new Set([
		...ownershipRuntime.jobs.filter((job) => job.ownerItemId === item.id).map((job) => job.id),
		...jobs.map((job) => job.id),
	]);
	const consumed =
		jobIds.size === 0
			? []
			: runtime.items.filter(
					(candidate) =>
						candidate.location.scope === "job" && jobIds.has(candidate.location.jobId),
				);
	const reservations =
		jobIds.size === 0
			? []
			: runtime.items.filter(
					(candidate) =>
						candidate.location.scope === "reserved" &&
						jobIds.has(candidate.location.jobId),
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
		jobs: jobIds.size === 0 ? runtime.jobs : runtime.jobs.filter((job) => !jobIds.has(job.id)),
		jobQueue: runtime.jobQueue.filter((request) => request.ownerItemId !== item.id),
	};
	for (const consumedItem of consumed) {
		if (!draft.items.some((candidate) => candidate.id === consumedItem.id)) continue;
		const discarded = yield* discardRuntimeItemTreeFx({
			ownershipRuntime,
			item: consumedItem,
			space: origin.space,
			ownerItemId: item.id,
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
	if (replacement !== undefined) {
		const geometry = yield* readBoardGeometryFx({
			runtime: draft,
			space: origin.space,
		});
		// Hard replacement admits only the captured cell; searching the Board for
		// another vacancy cannot produce an acceptable destination.
		if (
			!isSpaceCellFn({
				geometry,
				position: origin.position,
			}) ||
			!isSameGridLocationFn({
				left: origin,
				right: replacement.location,
			}) ||
			readEmptyLocationsFn({
				locations: [
					origin,
				],
				runtime: draft,
			}).length === 0
		)
			return yield* new PlacementUnavailableError({
				itemUid: replacement.item.uid,
				placement: "drop",
				quantity: 1,
				remainingQuantity: 1,
				reason: PlacementUnavailableError.Reason.BoardFull,
			});
		const placed = applyPlacementPlanFn({
			plan: {
				spawn: [
					replacement,
				],
			},
			runtime: draft,
		});
		const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
		index?.shareAppendFn(draft.items, placed.items);
		draft = placed;
		facts.push({
			type: "item:spawned",
			itemId: replacement.id,
			itemUid: replacement.item.uid,
			originItemId: item.id,
			location: replacement.location,
		});
	}
	for (const reservation of reservations) {
		if (!draft.items.some((candidate) => candidate.id === reservation.id)) continue;
		const placed = yield* placeRuntimeItemFx({
			itemId: reservation.id,
			origin,
			originItemId: item.id,
			runtime: draft,
		});
		draft = placed.runtime;
		facts.push(...placed.events);
	}
	const materialLocation = item.location;
	if (
		isMatching(
			{
				scope: P.union("job", "reserved"),
			},
			materialLocation,
		) &&
		draft.jobs.some((job) => job.id === materialLocation.jobId)
	) {
		const reconciled = yield* abortJobRuntimeFx({
			reason: "material-removed",
			jobId: materialLocation.jobId,
			runtime: draft,
		});
		draft = reconciled.runtime;
		facts.push(...reconciled.facts);
	}
	const released = yield* releaseOwnerInputsFx({
		owner: item,
		origin,
		runtime: draft,
	});
	draft = released.runtime;
	facts.push(...released.events);
	return {
		runtime: draft,
		facts,
	} satisfies forceRemoveRuntimeItemFx.Result;
});
