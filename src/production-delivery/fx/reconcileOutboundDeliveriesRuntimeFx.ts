import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readDeliveryTravelDurationMsFn } from "~/production-delivery/fn/readDeliveryTravelDurationMsFn";
import { resolveInputMaterialFn } from "~/production-input/fn/resolveInputMaterialFn";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import { isLineInputClosedFn } from "~/production-job/fn/isLineInputClosedFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { DeliveryRuntimeItemSchema } from "~/game-runtime/schema/DeliveryRuntimeItemSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { LineInputDeliveryTargetSchema } from "~/production-delivery/schema/LineInputDeliveryTargetSchema";

export namespace reconcileOutboundDeliveriesRuntimeFx {
	export interface Props {
		readonly returnExecutionUidsByOwnerItemId?: ReadonlyMap<
			IdSchema.Type,
			ReadonlySet<IdSchema.Type>
		>;
		readonly returnFromByOwnerItemId?: ReadonlyMap<IdSchema.Type, BoardLocationSchema.Type>;
		readonly runtime: RuntimeSchema.Type;
	}
}

// Physical capacity includes every stored root until terminal settlement removes it.
const countStoredSlotRootsFn = (
	runtime: RuntimeSchema.Type,
	target: LineInputDeliveryTargetSchema.Type,
) =>
	runtime.items.reduce(
		(total, item) =>
			item.location.scope === LocationScopeEnumSchema.enum.Input &&
			item.location.ownerItemId === target.ownerItemId &&
			item.location.executionUid === target.executionUid &&
			item.location.inputIndex === target.inputIndex
				? total + 1
				: total,
		0,
	);

const isOutboundDeliveryFn = (
	item: RuntimeItemSchema.Type,
): item is DeliveryRuntimeItemSchema.Type =>
	item.location.scope === LocationScopeEnumSchema.enum.Delivery &&
	item.location.phase === "outbound";

const readReconciliationLookupsFn = (
	runtime: RuntimeSchema.Type,
	population?: RuntimeItemIndexFx.Population,
) => {
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	const storedQuantityBySlot = new Map<string, number>();
	const closedExecutionUidsByOwnerItemId = new Map<IdSchema.Type, Set<IdSchema.Type>>();
	let duplicateItemIds = population?.hasDuplicateIds ?? false;
	const length = population === undefined ? runtime.items.length : population.held.length;
	// Input capacity is current value data: Input -> Reserved keeps held topology.
	for (let index = 0; index < length; index += 1) {
		const item = runtime.items[population === undefined ? index : population.held[index]];
		if (population === undefined) {
			if (itemsById.has(item.id)) duplicateItemIds = true;
			else itemsById.set(item.id, item);
		}
		if (item.location.scope !== LocationScopeEnumSchema.enum.Input) continue;
		const key = JSON.stringify([
			item.location.ownerItemId,
			item.location.executionUid,
			item.location.inputIndex,
		]);
		storedQuantityBySlot.set(key, (storedQuantityBySlot.get(key) ?? 0) + 1);
	}
	for (const job of runtime.jobs) {
		const lines =
			closedExecutionUidsByOwnerItemId.get(job.ownerItemId) ?? new Set<IdSchema.Type>();
		lines.add(job.executionUid);
		closedExecutionUidsByOwnerItemId.set(job.ownerItemId, lines);
	}
	return {
		itemsById,
		storedQuantityBySlot,
		closedExecutionUidsByOwnerItemId,
		duplicateItemIds,
	};
};

/**
 * Reconciles every outbound soft claim against current physical input truth.
 *
 * Earlier runtime order wins; callers may invalidate exact owner-line
 * targets when their pending intent is removed. A delivery without available capacity
 * becomes a canonical return using the target owner's current board position as the persisted
 * return origin.
 */
export const reconcileOutboundDeliveriesRuntimeFx = Effect.fnUntraced(function* ({
	returnFromByOwnerItemId,
	returnExecutionUidsByOwnerItemId,
	runtime,
}: reconcileOutboundDeliveriesRuntimeFx.Props) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const population = runtimeItemIndex?.peekPopulationFn(runtime.items);
	const outbound = population === undefined ? runtime.items.filter(isOutboundDeliveryFn) : [];
	if (population !== undefined) {
		for (const ordinal of population.deliveries) {
			const item = runtime.items[ordinal];
			if (isOutboundDeliveryFn(item)) outbound.push(item);
		}
	}
	if (outbound.length === 0) return runtime;
	// One delivery keeps ordinary reads; repeated work shares only this call's structural facts.
	const lookups =
		outbound.length > 1 ? readReconciliationLookupsFn(runtime, population) : undefined;
	// With unique IDs, returns change no Board owners, Input roots or Jobs in these lookups.
	const indexed = lookups !== undefined && !lookups.duplicateItemIds ? lookups : undefined;
	const remainingTargetBySlot = new Map<string, number>();
	let nextRuntime = runtime;
	const returningByItemId = new Map<IdSchema.Type, RuntimeItemSchema.Type>();

	for (const current of outbound) {
		if (current.location.phase !== "outbound") continue;

		const { target } = current.location;
		let owner: RuntimeItemSchema.Type | undefined;
		if (indexed === undefined)
			owner = nextRuntime.items.find((candidate) => candidate.id === target.ownerItemId);
		else if (population !== undefined && runtimeItemIndex !== undefined)
			owner = runtime.items[runtimeItemIndex.findSlotFn(runtime.items, target.ownerItemId)];
		else owner = indexed.itemsById.get(target.ownerItemId);
		const line =
			owner === undefined
				? undefined
				: readItemLineUseFn({
						item: owner.item,
						executionUid: target.executionUid,
					});
		let retained = false;
		const returnRequested =
			returnExecutionUidsByOwnerItemId?.get(target.ownerItemId)?.has(target.executionUid) ===
			true;
		if (
			!returnRequested &&
			owner?.location.scope === LocationScopeEnumSchema.enum.Board &&
			line?.type === "production"
		) {
			const input = line.input[target.inputIndex];
			if (
				input !== undefined &&
				input.type === TypeSchema.enum.Materials &&
				matchesItemSelectorFn({
					item: current.item,
					selector: input.query.selector,
				}) &&
				!(indexed === undefined
					? isLineInputClosedFn({
							ownerItemId: owner.id,
							executionUid: line.uid,
							runtime: nextRuntime,
						})
					: indexed.closedExecutionUidsByOwnerItemId.get(owner.id)?.has(line.uid) ===
						true)
			) {
				const key = JSON.stringify([
					owner.id,
					line.uid,
					target.inputIndex,
				]);
				let remainingTarget = remainingTargetBySlot.get(key);
				if (remainingTarget === undefined) {
					const storedQuantity =
						indexed === undefined
							? countStoredSlotRootsFn(nextRuntime, target)
							: (indexed.storedQuantityBySlot.get(key) ?? 0);
					const resolution = resolveInputMaterialFn({
						input,
						storedQuantity,
					});
					remainingTarget = Math.max(
						0,
						(resolution.required.max ?? Infinity) - storedQuantity,
					);
				}
				if (remainingTarget > 0) {
					remainingTargetBySlot.set(key, remainingTarget - 1);
					retained = true;
				}
			}
		}
		if (retained) continue;

		const retainedOrigin = returnFromByOwnerItemId?.get(target.ownerItemId);
		let returnFrom = retainedOrigin ?? current.location.origin;
		if (owner?.location.scope === LocationScopeEnumSchema.enum.Board)
			returnFrom = owner.location;
		const revised = yield* reviseRuntimeItemFx({
			item: {
				...current,
				location: {
					scope: LocationScopeEnumSchema.enum.Delivery,
					phase: "returning" as const,
					generation: current.location.generation + 1,
					origin: current.location.origin,
					remainingDurationMs: readDeliveryTravelDurationMsFn({
						from: returnFrom,
						to: current.location.origin,
					}),
					returnFrom,
				},
			},
		});
		if (indexed !== undefined) {
			returningByItemId.set(revised.id, revised);
			continue;
		}
		nextRuntime = {
			...nextRuntime,
			items: nextRuntime.items.map((candidate) =>
				candidate.id === revised.id ? revised : candidate,
			),
		} satisfies RuntimeSchema.Type;
	}

	if (returningByItemId.size === 0) return nextRuntime;
	const items = nextRuntime.items.map((item) => returningByItemId.get(item.id) ?? item);
	// Only the unique-ID indexed path fills returningByItemId; duplicate fallback may change topology.
	runtimeItemIndex?.shareTopologyFn(nextRuntime.items, items);
	return {
		...nextRuntime,
		items,
	};
});
