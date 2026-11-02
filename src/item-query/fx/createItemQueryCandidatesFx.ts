import { Effect } from "effect";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import type { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";

interface Population {
	readonly bySpace: ReadonlyMap<IdSchema.Type, readonly number[]>;
	readonly held: readonly number[];
}

const preparePopulationFn = (runtime: RuntimeSchema.Type): Population => {
	const bySpace = new Map<IdSchema.Type, number[]>();
	const held: number[] = [];
	for (const [index, item] of runtime.items.entries()) {
		const origin = readPhysicalRootOriginFn(item.location);
		if (origin === undefined) {
			// Resolve only after selector filtering; even remote selected held Items must validate ancestry.
			held.push(index);
			continue;
		}
		const local = bySpace.get(origin.space);
		if (local === undefined)
			bySpace.set(origin.space, [
				index,
			]);
		else local.push(index);
	}
	return {
		bySpace,
		held,
	};
};

const readCandidatesFn = (
	runtime: RuntimeSchema.Type,
	local: readonly number[],
	held: readonly number[],
) => {
	const candidates: RuntimeItemSchema.Type[] = [];
	let cursor = 0;
	// Merge original ordinals, not IDs: consumers rely on order and distinct entries may share an ID.
	for (const index of local) {
		while (cursor < held.length && held[cursor] < index) {
			candidates.push(runtime.items[held[cursor]]);
			cursor += 1;
		}
		candidates.push(runtime.items[index]);
	}
	for (; cursor < held.length; cursor += 1) candidates.push(runtime.items[held[cursor]]);
	return candidates;
};

const prepareBoardCellsFn = (runtime: RuntimeSchema.Type, local: readonly number[]) => {
	const cells = new Map<string, number[]>();
	for (const index of local) {
		const location = runtime.items[index].location;
		// Delivery origins are placement claims, not standing occupants for Pattern.
		if (location.scope !== "board") continue;
		const key = `${location.position.x}:${location.position.y}`;
		const occupants = cells.get(key);
		if (occupants === undefined)
			cells.set(key, [
				index,
			]);
		else occupants.push(index);
	}
	return cells;
};

/** One immutable snapshot owns lazy Space populations; no revision key or cross-wave invalidation. */
export const createItemQueryCandidatesFx = (runtime: RuntimeSchema.Type) =>
	Effect.sync((): ItemQueryCandidatesFx.Service => {
		let population: Population | undefined;
		const candidatesBySpace = new Map<IdSchema.Type, readonly RuntimeItemSchema.Type[]>();
		const boardCellsBySpace = new Map<IdSchema.Type, ReadonlyMap<string, readonly number[]>>();
		return {
			runtime,
			readFx: (space) =>
				Effect.sync(() => {
					const cached = candidatesBySpace.get(space);
					if (cached !== undefined) return cached;
					population ??= preparePopulationFn(runtime);
					const candidates = readCandidatesFn(
						runtime,
						population.bySpace.get(space) ?? [],
						population.held,
					);
					candidatesBySpace.set(space, candidates);
					return candidates;
				}),
			readNearbyBoardFx: ({ space, position }) =>
				Effect.sync(() => {
					let cells = boardCellsBySpace.get(space);
					if (cells === undefined) {
						population ??= preparePopulationFn(runtime);
						cells = prepareBoardCellsFn(runtime, population.bySpace.get(space) ?? []);
						boardCellsBySpace.set(space, cells);
					}
					const ordinals: number[] = [];
					for (let y = position.y - 1; y <= position.y + 1; y += 1) {
						for (let x = position.x - 1; x <= position.x + 1; x += 1) {
							const occupants = cells.get(`${x}:${y}`);
							if (occupants !== undefined) ordinals.push(...occupants);
						}
					}
					// Keep every occurrence, including transient duplicate IDs or occupants of the same cell.
					return ordinals
						.sort((left, right) => left - right)
						.map((index) => runtime.items[index]);
				}),
		};
	});
