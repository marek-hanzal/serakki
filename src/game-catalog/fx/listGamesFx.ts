import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { compareGameDirectorySourcesFn } from "~/game-catalog/fn/compareGameDirectorySourcesFn";
import { Effect } from "effect";

import { readGameDirectoryDescriptorFn } from "~/game-catalog/fn/readGameDirectoryDescriptorFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

/** Lists validated package descriptors without installing package resources. */
export const listGamesFx = Effect.fn("listGamesFx")(function* () {
	const storage = yield* GameDirectoryStorage;
	const files = yield* storage.listFx;
	const grouped = new Map<string, GameDirectoryFileSchema.Type[]>();
	for (const file of files) {
		const candidates = grouped.get(file.packageId) ?? [];
		candidates.push(file);
		grouped.set(file.packageId, candidates);
	}
	return yield* Effect.forEach(grouped.values(), (candidates) =>
		Effect.gen(function* () {
			const ordered = [
				...candidates,
			].sort((left, right) => compareGameDirectorySourcesFn(left.source, right.source));
			for (const file of ordered) {
				const descriptor = readGameDirectoryDescriptorFn(file);
				if (descriptor !== undefined) {
					if (file.iconUrl === undefined || file.resourceAccess === undefined)
						return descriptor;
					if (storage.createMediaUrlFx === undefined)
						return yield* Effect.fail(new Error("Game media access is unavailable."));
					return {
						...descriptor,
						iconUrl: yield* storage.createMediaUrlFx({
							filename: file.filename,
							url: file.iconUrl,
							access: file.resourceAccess,
						}),
					};
				}
			}
			return null;
		}),
	).pipe(Effect.map((descriptors) => descriptors.filter((descriptor) => descriptor !== null)));
});
