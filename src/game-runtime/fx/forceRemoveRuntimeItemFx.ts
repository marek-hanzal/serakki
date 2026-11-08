import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect, Option } from "effect";

import type { EngineFact } from "~/game-event/type/EngineFact";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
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
		/** A hard replacement must occupy the exact released cell. */
		readonly replacement?: RuntimeItemSchema.Type;
	}

	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly facts: readonly EngineFact[];
	}
}

/** Cancels owned work and removes the exact identity and its Inventories. Nothing publishes here. */
export const forceRemoveRuntimeItemFx = Effect.fnUntraced(function* ({
	item,
	origin,
	runtime,
	replacement,
}: forceRemoveRuntimeItemFx.Props) {
	yield* assertItemAvailableFx(item);
	const jobs = runtime.jobs.filter((job) => job.ownerItemId === item.id);
	const facts: EngineFact[] = jobs.map((job) => ({
		type: "job:aborted",
		space: origin.space,
		jobId: job.id,
		ownerItemId: item.id,
		itemUid: item.item.uid,
		productionUid: job.productionUid,
		reason: "owner-removed",
	}));
	let draft: RuntimeSchema.Type = {
		...runtime,
		jobs:
			jobs.length === 0
				? runtime.jobs
				: runtime.jobs.filter((job) => job.ownerItemId !== item.id),
	};
	const removed = yield* removeRuntimeItemIdentityFx({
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
	return {
		runtime: draft,
		facts,
	} satisfies forceRemoveRuntimeItemFx.Result;
});
