import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readDeliveryTravelDurationMsFn } from "~/production-delivery/fn/readDeliveryTravelDurationMsFn";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import { isLineInputClosedFn } from "~/production-job/fn/isLineInputClosedFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { isOutboundDeliveryFn } from "~/production-delivery/fn/isOutboundDeliveryFn";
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

const readReconciliationLookupsFn = (
	runtime: RuntimeSchema.Type,
	referencedItemIds: ReadonlySet<IdSchema.Type>,
	population?: RuntimeItemIndexFx.DeliveryPopulation,
	jobExecutions?: ReadonlyMap<IdSchema.Type, ReadonlySet<IdSchema.Type>>,
) => {
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	const storedQuantityBySlot = new Map<string, number>();
	const closedExecutionUidsByOwnerItemId = new Map<IdSchema.Type, Set<IdSchema.Type>>();
	let aliasedReferences = population?.hasDuplicateIds ?? false;
	const length = population === undefined ? runtime.items.length : population.held.length;
	// Input capacity is current value data: Input -> Reserved keeps held topology.
	for (let index = 0; index < length; index += 1) {
		const item = runtime.items[population === undefined ? index : population.held[index]];
		if (population === undefined && referencedItemIds.has(item.id)) {
			if (itemsById.has(item.id)) aliasedReferences = true;
			else itemsById.set(item.id, item);
		}
		if (
			item.location.scope !== LocationScopeEnumSchema.enum.Input ||
			!referencedItemIds.has(item.location.ownerItemId)
		)
			continue;
		const key = JSON.stringify([
			item.location.ownerItemId,
			item.location.executionUid,
			item.location.inputIndex,
		]);
		storedQuantityBySlot.set(key, (storedQuantityBySlot.get(key) ?? 0) + 1);
	}
	if (jobExecutions === undefined)
		for (const job of runtime.jobs) {
			if (!referencedItemIds.has(job.ownerItemId)) continue;
			const lines =
				closedExecutionUidsByOwnerItemId.get(job.ownerItemId) ?? new Set<IdSchema.Type>();
			lines.add(job.executionUid);
			closedExecutionUidsByOwnerItemId.set(job.ownerItemId, lines);
		}
	return {
		itemsById,
		storedQuantityBySlot,
		closedExecutionUidsByOwnerItemId: jobExecutions ?? closedExecutionUidsByOwnerItemId,
		aliasedReferences,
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
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Reconciliation claims capacity in runtime order, then either batches unaliased returns or applies each aliased return before the next claim.
export const reconcileOutboundDeliveriesRuntimeFx = Effect.fnUntraced(function* ({
	returnFromByOwnerItemId,
	returnExecutionUidsByOwnerItemId,
	runtime,
}: reconcileOutboundDeliveriesRuntimeFx.Props) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const population = runtimeItemIndex?.peekDeliveryPopulationFn(runtime.items);
	const outbound = population === undefined ? runtime.items.filter(isOutboundDeliveryFn) : [];
	if (population !== undefined) {
		for (const ordinal of population.deliveries) {
			const item = runtime.items[ordinal];
			if (isOutboundDeliveryFn(item)) outbound.push(item);
		}
	}
	if (outbound.length === 0) return runtime;
	// Only target owners are read and outbound identities rewritten. Prepare facts
	// for those IDs on either topology path, checking every occurrence for aliases
	// and physical Input capacity. One delivery keeps its ordinary reads.
	const referencedItemIds =
		outbound.length > 1
			? new Set(
					outbound.flatMap((item) => [
						item.id,
						item.location.target.ownerItemId,
					]),
				)
			: undefined;
	const lookups =
		referencedItemIds !== undefined
			? readReconciliationLookupsFn(
					runtime,
					referencedItemIds,
					population,
					runtimeItemIndex?.readJobExecutionsFn(runtime.jobs, referencedItemIds),
				)
			: undefined;
	// Unaliased read/write IDs keep Board owners, Input roots and Jobs stable across returns.
	const indexed = lookups !== undefined && !lookups.aliasedReferences ? lookups : undefined;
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
					remainingTarget = Math.max(0, input.quantity - storedQuantity);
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
		// biome-ignore lint/plugin/review-if-heavy-block: Phase, slot capacity and return placement are ordered checks. Only unaliased replacements can be deferred into a batch.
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
	// Unaliased delivery IDs cannot rewrite another scope; unrelated duplicates keep their topology.
	runtimeItemIndex?.shareTopologyFn(nextRuntime.items, items);
	return {
		...nextRuntime,
		items,
	};
});
