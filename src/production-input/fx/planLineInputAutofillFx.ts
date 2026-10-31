import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { filterInputSlotItemsFn } from "~/production-input/fn/filterInputSlotItemsFn";
import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import { isLineInputClosedFn } from "~/line-execution/fn/isLineInputClosedFn";
import { readBoardItemLineFx } from "~/line-execution/fx/readBoardItemLineFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { TypeSchema } from "~/production-input/schema/TypeSchema";

export namespace planLineInputAutofillFx {
	export interface Props {
		readonly includeIncomingDeliveries?: boolean;
		/** Omission plans the whole line; a target allocates only this material slot. */
		readonly inputIndex?: number;
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly excludedSourceItemIds?: ReadonlySet<IdSchema.Type>;
	}

	export interface Entry {
		readonly inputIndex: number;
		readonly sourceItemId: IdSchema.Type;
	}

	export interface MaterialCounts {
		readonly sourceQuantity: number;
		readonly incomingClaimQuantity: number;
	}

	export interface Result {
		readonly entry: readonly Entry[];
		readonly remainingMissingQuantity: number;
		/** Raw per-slot counts from this read, before claim expiry, source exclusions or allocation. */
		readonly materialByInputIndex: ReadonlyMap<number, MaterialCounts>;
	}
}

const compareCandidatesFn = (owner: BoardRuntimeItemSchema.Type) => {
	return (left: BoardRuntimeItemSchema.Type, right: BoardRuntimeItemSchema.Type) => {
		return (
			Math.abs(left.location.position.x - owner.location.position.x) +
				Math.abs(left.location.position.y - owner.location.position.y) -
				(Math.abs(right.location.position.x - owner.location.position.x) +
					Math.abs(right.location.position.y - owner.location.position.y)) ||
			left.location.position.y - right.location.position.y ||
			left.location.position.x - right.location.position.x ||
			left.id.localeCompare(right.id)
		);
	};
};

/**
 * Plans deterministic automatic material delivery for one exact line.
 *
 * Each input applies its query. Sources in the owner's Board space sort by distance and stable slot order.
 * Required minima are allocated across every slot before compatible range inputs receive optional
 * top-ups toward their maximum. The planner does not mutate runtime truth itself.
 */
export const planLineInputAutofillFx = Effect.fn("planLineInputAutofillFx")(function* ({
	includeIncomingDeliveries = true,
	inputIndex: targetInputIndex,
	ownerItemId,
	executionUid,
	runtime,
	excludedSourceItemIds,
}: planLineInputAutofillFx.Props) {
	const { line, owner } = yield* readBoardItemLineFx({
		ownerItemId,
		executionUid,
		runtime,
	});
	const candidatesById = new Map<string, BoardRuntimeItemSchema.Type>();
	const entries: planLineInputAutofillFx.Entry[] = [];
	const materialByInputIndex = new Map<number, planLineInputAutofillFx.MaterialCounts>();
	const slots: {
		readonly closed: boolean;
		readonly inputIndex: number;
		readonly matchingRuntimeItemIds: ReadonlySet<IdSchema.Type>;
		readonly maxQuantity: number;
		readonly minQuantity: number;
		plannedQuantity: number;
		occupiedQuantity: number;
	}[] = [];

	for (const [inputIndex, input] of line.input.entries()) {
		if (targetInputIndex !== undefined && inputIndex !== targetInputIndex) continue;
		if (input.type !== TypeSchema.enum.Materials) continue;

		const storedItems = filterInputSlotItemsFn({
			inputIndex,
			items: runtime.items,
			executionUid,
			ownerItemId,
		});
		const deliveryClaims = readLineInputDeliveryClaimsFn({
			inputIndex,
			executionUid,
			ownerItemId,
			runtime,
		});
		const usableQuantity = storedItems.filter(
			(item) => item.schedule?.remainingDurationMs !== 0,
		).length;
		const incomingQuantity = includeIncomingDeliveries
			? deliveryClaims.filter(({ delivery }) => delivery.schedule?.remainingDurationMs !== 0)
					.length
			: 0;
		// Expired roots still own capacity until terminal settlement removes them.
		// Coverage may ignore in-flight supply, never its already admitted claims.
		const occupiedQuantity = storedItems.length + deliveryClaims.length;
		const closed =
			runtime.jobQueue.some(
				(request) =>
					request.ownerItemId === ownerItemId &&
					request.executionUid === executionUid &&
					request.materialSelected,
			) ||
			isLineInputClosedFn({
				ownerItemId,
				executionUid,
				runtime,
			});
		const matchingItems = readLineInputAutofillSourcesFn({
			owner,
			runtime,
			query: input.query,
		});
		materialByInputIndex.set(inputIndex, {
			sourceQuantity: matchingItems.length,
			incomingClaimQuantity: deliveryClaims.length,
		});
		for (const candidate of matchingItems)
			if (!excludedSourceItemIds?.has(candidate.id))
				candidatesById.set(candidate.id, candidate);

		slots.push({
			closed,
			inputIndex,
			matchingRuntimeItemIds: new Set(
				matchingItems
					.filter((item) => !excludedSourceItemIds?.has(item.id))
					.map((item) => item.id),
			),
			maxQuantity: input.quantity.max ?? Infinity,
			minQuantity: input.quantity.min,
			plannedQuantity: usableQuantity + incomingQuantity,
			occupiedQuantity,
		});
	}

	const candidates = [
		...candidatesById.values(),
	].sort(compareCandidatesFn(owner));
	const allocatedItemIds = new Set<IdSchema.Type>();
	const allocateToFn = (slot: (typeof slots)[number], targetQuantity: number) => {
		for (const candidate of candidates) {
			if (slot.plannedQuantity >= targetQuantity || slot.occupiedQuantity >= slot.maxQuantity)
				break;
			if (
				allocatedItemIds.has(candidate.id) ||
				!slot.matchingRuntimeItemIds.has(candidate.id)
			)
				continue;
			entries.push({
				inputIndex: slot.inputIndex,
				sourceItemId: candidate.id,
			});
			allocatedItemIds.add(candidate.id);
			slot.plannedQuantity += 1;
			slot.occupiedQuantity += 1;
		}
	};

	// Exact selectors and query reaches form nested or disjoint source sets for one owner.
	// Fill narrower sets first so a broad input cannot strand an otherwise satisfiable minimum.
	const requiredSlots = [
		...slots,
	].sort((left, right) => left.matchingRuntimeItemIds.size - right.matchingRuntimeItemIds.size);
	for (const slot of requiredSlots) {
		if (!slot.closed) allocateToFn(slot, slot.minQuantity);
	}
	const remainingMissingQuantity = slots.reduce(
		(total, slot) => total + Math.max(0, slot.minQuantity - slot.plannedQuantity),
		0,
	);
	// Only material still unclaimed after every minimum may optimize range inputs toward max.
	for (const slot of slots) {
		if (!slot.closed && slot.maxQuantity > slot.minQuantity) {
			allocateToFn(slot, slot.maxQuantity);
		}
	}

	return {
		entry: entries,
		remainingMissingQuantity,
		materialByInputIndex,
	} satisfies planLineInputAutofillFx.Result;
});
