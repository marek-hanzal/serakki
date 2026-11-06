import { Effect } from "effect";

import type { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import type { JobSchema } from "~/production-job/schema/JobSchema";

type Items = readonly RuntimeItemSchema.Type[];

interface Topology {
	readonly firstSlotById: ReadonlyMap<IdSchema.Type, number>;
	readonly population: RuntimeItemIndexFx.Population;
}

interface TopologyCell {
	index?: Topology;
	delivery?: DeliveryTopology;
}

interface DeliveryTopology {
	/** Membership proof only: these ordinals belong to the original prepared array. */
	readonly baseIds: ReadonlyMap<IdSchema.Type, number>;
	readonly introducedIds: ReadonlySet<IdSchema.Type>;
	readonly slots: Map<IdSchema.Type, number>;
	readonly population: RuntimeItemIndexFx.DeliveryPopulation;
}

interface JobExecutions {
	readonly owners: ReadonlySet<IdSchema.Type>;
	readonly lines: ReadonlyMap<IdSchema.Type, ReadonlySet<IdSchema.Type>>;
}

const createTopologyFn = (items: Items): Topology => {
	const firstSlotById = new Map<IdSchema.Type, number>();
	const bySpace = new Map<IdSchema.Type, number[]>();
	const held: number[] = [];
	const deliveries: number[] = [];
	for (let ordinal = 0; ordinal < items.length; ordinal += 1) {
		const item = items[ordinal];
		const itemId = item.id;
		if (!firstSlotById.has(itemId)) firstSlotById.set(itemId, ordinal);
		if (item.location.scope === "delivery") deliveries.push(ordinal);
		const origin = readPhysicalRootOriginFn(item.location);
		if (origin === undefined) {
			held.push(ordinal);
			continue;
		}
		const local = bySpace.get(origin.space);
		if (local === undefined)
			bySpace.set(origin.space, [
				ordinal,
			]);
		else local.push(ordinal);
	}
	return {
		firstSlotById,
		population: {
			bySpace,
			held,
			deliveries,
			hasDuplicateIds: firstSlotById.size !== items.length,
		},
	};
};

const prepareDeliveryTopologyFn = (items: Items, index: Topology) => {
	if (index.population.hasDuplicateIds) return undefined;
	const slots = new Map<IdSchema.Type, number>();
	for (const ordinal of index.population.deliveries) {
		const location = items[ordinal].location;
		if (location.scope !== "delivery" || location.phase !== "outbound") continue;
		const ownerId = location.target.ownerItemId;
		const slot = index.firstSlotById.get(ownerId);
		if (slot !== undefined) slots.set(ownerId, slot);
	}
	return {
		baseIds: index.firstSlotById,
		introducedIds: new Set<IdSchema.Type>(),
		slots,
		population: index.population,
	} satisfies DeliveryTopology;
};

const removeOrdinalFn = (ordinals: readonly number[], removed: number) => {
	const remaining: number[] = [];
	for (const ordinal of ordinals)
		if (ordinal !== removed) remaining.push(ordinal > removed ? ordinal - 1 : ordinal);
	return remaining;
};

const removeDeliveryTopologyFn = (source: DeliveryTopology, previous: Items, removed: number) => {
	const introducedIds = new Set(source.introducedIds);
	introducedIds.delete(previous[removed].id);
	const slots = new Map<IdSchema.Type, number>();
	for (const [id, ordinal] of source.slots)
		if (ordinal !== removed) slots.set(id, ordinal > removed ? ordinal - 1 : ordinal);
	return {
		baseIds: source.baseIds,
		introducedIds,
		slots,
		population: {
			held: removeOrdinalFn(source.population.held, removed),
			deliveries: removeOrdinalFn(source.population.deliveries, removed),
			hasDuplicateIds: false,
		},
	} satisfies DeliveryTopology;
};

const appendDeliveryTopologyFn = (source: DeliveryTopology, previous: Items, next: Items) => {
	const introducedIds = new Set(source.introducedIds);
	const slots = new Map(source.slots);
	const held = [
		...source.population.held,
	];
	const deliveries = [
		...source.population.deliveries,
	];
	for (let ordinal = previous.length; ordinal < next.length; ordinal += 1) {
		const item = next[ordinal];
		// Retired base IDs conservatively prepare afresh, just like real aliases.
		if (source.baseIds.has(item.id) || introducedIds.has(item.id)) return undefined;
		introducedIds.add(item.id);
		slots.set(item.id, ordinal);
		if (item.location.scope === "delivery") deliveries.push(ordinal);
		if (readPhysicalRootOriginFn(item.location) === undefined) held.push(ordinal);
	}
	return {
		baseIds: source.baseIds,
		introducedIds,
		slots,
		population: {
			held,
			deliveries,
			hasDuplicateIds: false,
		},
	} satisfies DeliveryTopology;
};

/**
 * Each acquisition owns weak snapshot keys. Structural carry copies only sparse
 * ordinals; the original identity map is retained solely as membership proof.
 * No cell holds Item values, parent arrays, Runtime objects or ancestry.
 */
export const createRuntimeItemIndexFx = () =>
	Effect.sync((): RuntimeItemIndexFx.Service => {
		const cells = new WeakMap<Items, TopologyCell>();
		const jobExecutions = new WeakMap<readonly JobSchema.Type[], JobExecutions>();
		return {
			readPopulationFn: (items) => {
				const cell = cells.get(items);
				if (cell?.index !== undefined) return cell.index.population;
				const index = createTopologyFn(items);
				if (cell === undefined)
					cells.set(items, {
						index,
					});
				else {
					cell.index = index;
					// A complete preparation replaces the sparse carry's older membership base.
					cell.delivery = undefined;
				}
				return index.population;
			},
			peekPopulationFn: (items) => cells.get(items)?.index?.population,
			peekDeliveryPopulationFn: (items) => {
				const cell = cells.get(items);
				return cell?.index?.population ?? cell?.delivery?.population;
			},
			readJobExecutionsFn: (jobs, ownerItemIds) => {
				const cell = jobExecutions.get(jobs);
				if (
					cell !== undefined &&
					Array.from(ownerItemIds).every((id) => cell.owners.has(id))
				)
					return cell.lines;
				const lines = new Map<IdSchema.Type, Set<IdSchema.Type>>();
				for (const job of jobs) {
					if (!ownerItemIds.has(job.ownerItemId)) continue;
					const executions = lines.get(job.ownerItemId) ?? new Set<IdSchema.Type>();
					executions.add(job.executionUid);
					lines.set(job.ownerItemId, executions);
				}
				// Replace a missed cohort rather than accumulating historical negative IDs.
				jobExecutions.set(jobs, {
					owners: new Set(ownerItemIds),
					lines,
				});
				return lines;
			},
			findSlotFn: (items, itemId, itemUid) => {
				const cell = cells.get(items);
				const index = cell?.index;
				if (index === undefined && cell?.delivery !== undefined) {
					// Targets may change under a value-only topology receipt. Learn missing
					// hints from this exact array rather than assuming the previous target set.
					let first = cell.delivery.slots.get(itemId);
					if (first === undefined) {
						first = items.findIndex((item) => item.id === itemId);
						if (first >= 0) cell.delivery.slots.set(itemId, first);
					}
					return first < 0 || (itemUid !== undefined && items[first].item.uid !== itemUid)
						? -1
						: first;
				}
				const first = index?.firstSlotById.get(itemId);
				if (
					// biome-ignore lint/plugin/review-long-condition: A prepared index proves absence or confirms the first slot. A conflicting UID still needs the fallback scan for duplicate IDs.
					index !== undefined &&
					(first === undefined ||
						itemUid === undefined ||
						items[first].item.uid === itemUid)
				)
					return first ?? -1;
				// A later duplicate can be the first ID+UID match even when the first ID differs.
				return items.findIndex(
					(item) =>
						item.id === itemId && (itemUid === undefined || item.item.uid === itemUid),
				);
			},
			shareTopologyFn: (previous, next) => {
				if (previous.length !== next.length)
					throw new Error(
						`Runtime Item topology receipt changed length from ${previous.length} to ${next.length}.`,
					);
				if (previous === next) return;
				const previousCell = cells.get(previous);
				const nextCell = cells.get(next);
				if (previousCell?.index !== undefined && nextCell?.index !== undefined) return;
				const cell: TopologyCell = previousCell ?? nextCell ?? {};
				const index = previousCell?.index ?? nextCell?.index;
				const delivery = previousCell?.delivery ?? nextCell?.delivery;
				if (index !== undefined) {
					cell.index = index;
					// Preserve aliases of an already-known empty target cell as well.
					if (nextCell !== undefined && nextCell.index === undefined)
						nextCell.index = index;
				}
				if (delivery !== undefined) {
					cell.delivery = delivery;
					if (nextCell !== undefined && nextCell.delivery === undefined)
						nextCell.delivery = delivery;
				}
				// Join these exact keys even before preparation. Other aliases of two
				// formerly separate empty cells may prepare independently; no parent chain
				// retains abandoned drafts merely to merge every possible alias.
				// biome-ignore lint/plugin/review-if-heavy-block: The earlier guards resolve cache-cell ownership. Publish each alias only when its existing cell differs from the chosen cell.
				if (previousCell !== cell) cells.set(previous, cell);
				if (nextCell !== cell) cells.set(next, cell);
			},
			shareRemovalFn: (previous, next, removedOrdinal) => {
				if (
					next.length !== previous.length - 1 ||
					removedOrdinal < 0 ||
					removedOrdinal >= previous.length
				)
					throw new Error("Runtime Item removal receipt must remove one exact ordinal.");
				const cell = cells.get(previous);
				const source =
					cell?.delivery ??
					(cell?.index === undefined
						? undefined
						: prepareDeliveryTopologyFn(previous, cell.index));
				if (source === undefined || cells.has(next)) return;
				cells.set(next, {
					delivery: removeDeliveryTopologyFn(source, previous, removedOrdinal),
				});
			},
			shareAppendFn: (previous, next) => {
				if (next.length <= previous.length)
					throw new Error("Runtime Item append receipt must append to its exact prefix.");
				const cell = cells.get(previous);
				const source =
					cell?.delivery ??
					(cell?.index === undefined
						? undefined
						: prepareDeliveryTopologyFn(previous, cell.index));
				if (source === undefined || cells.has(next)) return;
				const delivery = appendDeliveryTopologyFn(source, previous, next);
				if (delivery !== undefined)
					cells.set(next, {
						delivery,
					});
			},
		};
	});
