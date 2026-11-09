import { Effect } from "effect";

import type { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

type Items = readonly RuntimeItemSchema.Type[];

interface Topology {
	readonly firstSlotById: ReadonlyMap<IdSchema.Type, number>;
	readonly population: RuntimeItemIndexFx.Population;
}

interface TopologyCell {
	index?: Topology;
	sparse?: SparseTopology;
	spaceOrdinals?: Map<IdSchema.Type, readonly number[]>;
}

interface SparseTopology {
	/** Membership proof only: base ordinals never resolve successor values. */
	readonly baseIds: ReadonlyMap<IdSchema.Type, number>;
	readonly introducedIds: ReadonlySet<IdSchema.Type>;
	readonly slots: Map<IdSchema.Type, number>;
}

const createTopologyFn = (items: Items): Topology => {
	const firstSlotById = new Map<IdSchema.Type, number>();
	const bySpace = new Map<IdSchema.Type, number[]>();
	for (let ordinal = 0; ordinal < items.length; ordinal += 1) {
		const item = items[ordinal];
		if (!firstSlotById.has(item.id)) firstSlotById.set(item.id, ordinal);
		const local = bySpace.get(item.location.space);
		if (local === undefined)
			bySpace.set(item.location.space, [
				ordinal,
			]);
		else local.push(ordinal);
	}
	return {
		firstSlotById,
		population: {
			bySpace,
			hasDuplicateIds: firstSlotById.size !== items.length,
		},
	};
};

const prepareSparseTopologyFn = (index: Topology): SparseTopology | undefined =>
	index.population.hasDuplicateIds
		? undefined
		: {
				baseIds: index.firstSlotById,
				introducedIds: new Set<IdSchema.Type>(),
				slots: new Map<IdSchema.Type, number>(),
			};

const removeSparseTopologyFn = (
	source: SparseTopology,
	previous: Items,
	removed: number,
): SparseTopology => {
	const introducedIds = new Set(source.introducedIds);
	introducedIds.delete(previous[removed].id);
	const slots = new Map<IdSchema.Type, number>();
	for (const [id, ordinal] of source.slots)
		if (ordinal !== removed) slots.set(id, ordinal > removed ? ordinal - 1 : ordinal);
	return {
		baseIds: source.baseIds,
		introducedIds,
		slots,
	};
};

const appendSparseTopologyFn = (
	source: SparseTopology,
	previous: Items,
	next: Items,
): SparseTopology | undefined => {
	const introducedIds = new Set(source.introducedIds);
	const slots = new Map(source.slots);
	for (let ordinal = previous.length; ordinal < next.length; ordinal += 1) {
		const item = next[ordinal];
		// Retired base IDs conservatively prepare afresh, just like real aliases.
		if (source.baseIds.has(item.id) || introducedIds.has(item.id)) return undefined;
		introducedIds.add(item.id);
		slots.set(item.id, ordinal);
	}
	return {
		baseIds: source.baseIds,
		introducedIds,
		slots,
	};
};

/** Weak snapshot keys retain only ordinals and identity membership, never Items or parent arrays. */
export const createRuntimeItemIndexFx = () =>
	Effect.sync((): RuntimeItemIndexFx.Service => {
		const cells = new WeakMap<Items, TopologyCell>();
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
					cell.sparse = undefined;
					cell.spaceOrdinals = undefined;
				}
				return index.population;
			},
			readPreparedSlotsFn: (items) => {
				const index = cells.get(items)?.index;
				return index?.population.hasDuplicateIds === false
					? index.firstSlotById
					: undefined;
			},
			readSpaceOrdinalsFn: (items, space) => {
				let cell = cells.get(items);
				if (cell === undefined) {
					cell = {};
					cells.set(items, cell);
				}
				if (cell.index !== undefined) return cell.index.population.bySpace.get(space) ?? [];
				cell.spaceOrdinals ??= new Map();
				const bySpace = cell.spaceOrdinals;
				const cached = bySpace.get(space);
				if (cached !== undefined) return cached;
				const ordinals: number[] = [];
				for (let ordinal = 0; ordinal < items.length; ordinal += 1)
					if (items[ordinal].location.space === space) ordinals.push(ordinal);
				bySpace.set(space, ordinals);
				return ordinals;
			},
			findSlotFn: (items, itemId, itemUid) => {
				const cell = cells.get(items);
				const index = cell?.index;
				if (index === undefined && cell?.sparse !== undefined) {
					let first = cell.sparse.slots.get(itemId);
					if (first === undefined) {
						first = items.findIndex((item) => item.id === itemId);
						if (first >= 0) cell.sparse.slots.set(itemId, first);
					}
					return first < 0 || (itemUid !== undefined && items[first].item.uid !== itemUid)
						? -1
						: first;
				}
				const first = index?.firstSlotById.get(itemId);
				if (
					// biome-ignore lint/plugin/review-long-condition: A prepared index proves absence or the first slot; conflicting UID requires a duplicate-aware scan.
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
				const sparse = previousCell?.sparse ?? nextCell?.sparse;
				if (index !== undefined) {
					cell.index = index;
					cell.spaceOrdinals = undefined;
					if (nextCell !== undefined && nextCell.index === undefined)
						nextCell.index = index;
				}
				if (sparse !== undefined) {
					cell.sparse = sparse;
					if (nextCell !== undefined && nextCell.sparse === undefined)
						nextCell.sparse = sparse;
				}
				// Join exact keys even before preparation, without retaining a parent chain.
				// biome-ignore lint/plugin/review-if-heavy-block: Independent cache-cell guards preserve exact aliases and do not represent one variant decision.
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
					cell?.sparse ??
					(cell?.index === undefined ? undefined : prepareSparseTopologyFn(cell.index));
				if (source === undefined || cells.has(next)) return;
				cells.set(next, {
					sparse: removeSparseTopologyFn(source, previous, removedOrdinal),
				});
			},
			shareAppendFn: (previous, next) => {
				if (next.length <= previous.length)
					throw new Error("Runtime Item append receipt must append to its exact prefix.");
				const cell = cells.get(previous);
				const source =
					cell?.sparse ??
					(cell?.index === undefined ? undefined : prepareSparseTopologyFn(cell.index));
				if (source === undefined || cells.has(next)) return;
				const sparse = appendSparseTopologyFn(source, previous, next);
				if (sparse !== undefined)
					cells.set(next, {
						sparse,
					});
			},
		};
	});
