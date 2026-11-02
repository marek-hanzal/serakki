import { Effect } from "effect";

import type { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

type Items = readonly RuntimeItemSchema.Type[];

interface Topology {
	readonly firstSlotById: ReadonlyMap<IdSchema.Type, number>;
	readonly population: RuntimeItemIndexFx.Population;
}

interface TopologyCell {
	index?: Topology;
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

/**
 * Each acquisition owns weak snapshot keys. Cells retain only ID/ordinal topology,
 * never Item values, Runtime objects, ancestor links or physical cell geometry.
 */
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
				else cell.index = index;
				return index.population;
			},
			peekPopulationFn: (items) => cells.get(items)?.index?.population,
			findSlotFn: (items, itemId, itemUid) => {
				const index = cells.get(items)?.index;
				const first = index?.firstSlotById.get(itemId);
				if (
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
				if (index !== undefined) {
					cell.index = index;
					// Preserve aliases of an already-known empty target cell as well.
					if (nextCell !== undefined && nextCell.index === undefined)
						nextCell.index = index;
				}
				// Join these exact keys even before preparation. Other aliases of two
				// formerly separate empty cells may prepare independently; no parent chain
				// retains abandoned drafts merely to merge every possible alias.
				if (previousCell !== cell) cells.set(previous, cell);
				if (nextCell !== cell) cells.set(next, cell);
			},
		};
	});
