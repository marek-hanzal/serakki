import { compareSerapackSourcesFn } from "~/serapack-catalog/fn/compareSerapackSourcesFn";
import { Effect } from "effect";

import { readSerapackDescriptorFn } from "~/serapack-catalog/fn/readSerapackDescriptorFn";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

/** Lists validated package descriptors without loading installed resource bodies. */
export const listSerapacksFx = Effect.fn("listSerapacksFx")(function* () {
	const storage = yield* SerapackStorage;
	const files = yield* storage.listFx;
	const grouped = new Map<string, SerapackStorage.Candidate[]>();
	for (const file of files) {
		const candidates = grouped.get(file.packageId) ?? [];
		candidates.push(file);
		grouped.set(file.packageId, candidates);
	}
	return yield* Effect.forEach(grouped.values(), (candidates) =>
		Effect.gen(function* () {
			const ordered = [
				...candidates,
			].sort((left, right) => compareSerapackSourcesFn(left.source, right.source));
			for (const file of ordered) {
				const descriptor = readSerapackDescriptorFn(file);
				if (descriptor !== undefined) return descriptor;
			}
			return null;
		}),
	).pipe(Effect.map((descriptors) => descriptors.filter((descriptor) => descriptor !== null)));
});
