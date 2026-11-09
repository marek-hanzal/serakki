import { Effect } from "effect";
import { type LoadedGameDirectory } from "~/game-catalog/type/LoadedGameDirectory";
import { type MediaUrl } from "~/resource-delivery/type/MediaUrl";
/** One loaded Game retains stable media identities and retires only its own consumer lifetime. */
export const createGameMediaUrlsFx = Effect.fn("createGameMediaUrlsFx")(
	(loaded: LoadedGameDirectory) =>
		Effect.sync(() => {
			const urls = new Map(
				loaded.payload.resources.map((resource) => [
					resource.uid,
					resource.url,
				]),
			);
			return {
				getFn: (uid: string): MediaUrl => {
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
