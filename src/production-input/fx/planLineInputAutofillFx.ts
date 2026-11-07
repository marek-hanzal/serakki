import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import { readLineInputAutofillStockFn } from "~/production-input/fn/readLineInputAutofillStockFn";
import { isLineInputClosedFn } from "~/production-job/fn/isLineInputClosedFn";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import { allocateMaterialSourcesFn } from "~/production-input/fn/allocateMaterialSourcesFn";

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
		/** Same-allocation coverage including all admitted incoming claims, regardless of the flag. */
		readonly remainingMissingQuantityWithIncoming: number;
		/** Raw per-slot counts from this read, before source exclusions or allocation. */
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
 * Every slot requests only its missing exact quantity, accounting for admitted delivery claims.
 * The planner does not mutate runtime truth itself.
 */
export const planLineInputAutofillFx = Effect.fnUntraced(function* ({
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
	const materialInputs = line.input.flatMap((input, inputIndex) => {
		if (targetInputIndex !== undefined && inputIndex !== targetInputIndex) return [];
		if (input.type !== TypeSchema.enum.Materials) return [];
		return [
			{
				inputIndex,
				input,
			},
		];
	});
	const materialByInputIndex = new Map<number, planLineInputAutofillFx.MaterialCounts>();
	if (materialInputs.length === 0)
		return {
			entry: [],
			remainingMissingQuantity: 0,
			remainingMissingQuantityWithIncoming: 0,
			materialByInputIndex,
		} satisfies planLineInputAutofillFx.Result;

	const stock = readLineInputAutofillStockFn({
		owner,
		runtime,
	});
	const storedQuantityByInputIndex = new Map<number, number>();
	for (const { location } of runtime.items) {
		if (
			location.scope === "input" &&
			location.ownerItemId === ownerItemId &&
			location.executionUid === executionUid
		)
			storedQuantityByInputIndex.set(
				location.inputIndex,
				(storedQuantityByInputIndex.get(location.inputIndex) ?? 0) + 1,
			);
	}
	const incomingQuantityByInputIndex = new Map<number, number>();
	for (const { inputIndex } of readLineInputDeliveryClaimsFn({
		executionUid,
		ownerItemId,
		runtime,
	}))
		incomingQuantityByInputIndex.set(
			inputIndex,
			(incomingQuantityByInputIndex.get(inputIndex) ?? 0) + 1,
		);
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
	const candidatesById = new Map<string, BoardRuntimeItemSchema.Type>();
	const slots: {
		readonly inputIndex: number;
		readonly matchingRuntimeItemIds: ReadonlySet<IdSchema.Type>;
		readonly requiredQuantity: number;
		readonly quantity: number;
		readonly incomingQuantity: number;
		plannedQuantity: number;
	}[] = [];

	for (const { inputIndex, input } of materialInputs) {
		const storedQuantity = storedQuantityByInputIndex.get(inputIndex) ?? 0;
		const incomingQuantity = incomingQuantityByInputIndex.get(inputIndex) ?? 0;
		// Coverage may ignore in-flight supply, never its already admitted claims.
		const occupiedQuantity = storedQuantity + incomingQuantity;
		const matchingItems = readLineInputAutofillSourcesFn({
			stock,
			query: input.query,
		});
		materialByInputIndex.set(inputIndex, {
			sourceQuantity: matchingItems.length,
			incomingClaimQuantity: incomingQuantity,
		});
		for (const candidate of matchingItems)
			if (!excludedSourceItemIds?.has(candidate.id))
				candidatesById.set(candidate.id, candidate);

		slots.push({
			inputIndex,
			matchingRuntimeItemIds: new Set(
				matchingItems
					.filter((item) => !excludedSourceItemIds?.has(item.id))
					.map((item) => item.id),
			),
			requiredQuantity: input.quantity,
			quantity: closed ? 0 : Math.max(0, input.quantity - occupiedQuantity),
			incomingQuantity,
			plannedQuantity: storedQuantity,
		});
	}

	const candidates = [
		...candidatesById.values(),
	].sort(compareCandidatesFn(owner));
	const entries = allocateMaterialSourcesFn(
		slots.map((slot) => ({
			inputIndex: slot.inputIndex,
			itemIds: candidates
				.filter(({ id }) => slot.matchingRuntimeItemIds.has(id))
				.map(({ id }) => id),
			quantity: slot.quantity,
		})),
	);
	for (const slot of slots)
		slot.plannedQuantity += entries.filter(
			({ inputIndex }) => inputIndex === slot.inputIndex,
		).length;
	const remainingMissingQuantity = slots.reduce(
		(total, slot) =>
			total +
			Math.max(
				0,
				slot.requiredQuantity -
					(slot.plannedQuantity +
						(includeIncomingDeliveries ? slot.incomingQuantity : 0)),
			),
		0,
	);
	const remainingMissingQuantityWithIncoming = slots.reduce(
		(total, slot) =>
			total +
			Math.max(0, slot.requiredQuantity - (slot.plannedQuantity + slot.incomingQuantity)),
		0,
	);

	return {
		entry: entries,
		remainingMissingQuantity,
		remainingMissingQuantityWithIncoming,
		materialByInputIndex,
	} satisfies planLineInputAutofillFx.Result;
});
