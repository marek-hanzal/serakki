import { Effect } from "effect";
import type { LoadedGameDirectoryResource } from "~/game-catalog/type/LoadedGameDirectoryResource";
import { type MediaUrl } from "~/resource-delivery/type/MediaUrl";
/** One loaded Game retains stable media identities and retires only its own consumer lifetime. */
export const createGameMediaUrlsFx = Effect.fn("createGameMediaUrlsFx")(
	(resources: ReadonlyArray<LoadedGameDirectoryResource>) =>
		Effect.sync(() => {
			const urls = new Map(
				resources.map((resource) => [
					resource.uid,
					resource.url,
				]),
			);
			return {
				getFn: (uid: number): MediaUrl => {
					const url = urls.get(uid);
					if (url === undefined) throw new Error(`Game resource ${uid} is unavailable.`);
					return url;
				},
				releaseFx: Effect.sync(() => {
					urls.clear();
				}),
			};
		}),
);
