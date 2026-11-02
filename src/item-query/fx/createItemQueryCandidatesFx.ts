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

/** One immutable snapshot owns lazy Space populations; no revision key or cross-wave invalidation. */
export const createItemQueryCandidatesFx = (runtime: RuntimeSchema.Type) =>
	Effect.sync((): ItemQueryCandidatesFx.Service => {
		let population: Population | undefined;
		const candidatesBySpace = new Map<IdSchema.Type, readonly RuntimeItemSchema.Type[]>();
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
		};
	});
