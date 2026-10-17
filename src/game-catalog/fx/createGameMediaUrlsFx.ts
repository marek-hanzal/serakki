import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import type { LoadedGameDirectory } from "~/game-catalog/fx/readGameDirectoryCandidatesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** One loaded Game retains stable media identities and retires only its own consumer lifetime. */
export const createGameMediaUrlsFx = Effect.fn("createGameMediaUrlsFx")(function* (
	loaded: LoadedGameDirectory,
	storage: GameDirectoryStorage,
) {
	let closed = false;
	const urls = new Map<string, MediaUrl>();
	for (const resource of loaded.payload.resources) {
		const access = loaded.payload.resourceAccess;
		if (access === undefined) {
			urls.set(resource.uid, resource.url);
			continue;
		}
		const filename = loaded.descriptor.filename;
		if (filename === undefined || storage.createMediaUrlFx === undefined)
			return yield* Effect.fail(new Error("Game media access is unavailable."));
		const url = yield* storage.createMediaUrlFx({
			filename,
			url: resource.url,
			access,
		});
		urls.set(
			resource.uid,
			typeof url === "string"
				? url
				: {
						key: url.key,
						useFx: (consumeFx) =>
							Effect.suspend(() =>
								closed
									? Effect.fail(new Error("Game media URLs are released."))
									: url.useFx((actualUrl) =>
											Effect.gen(function* () {
												if (closed)
													return yield* Effect.fail(
														new Error("Game media URLs are released."),
													);
												return yield* consumeFx(actualUrl);
											}),
										),
							),
					},
		);
	}
	return {
		getFn: (uid: string): MediaUrl => {
			const url = urls.get(uid);
			if (url === undefined) throw new Error(`Game resource ${uid} is unavailable.`);
			return url;
		},
		releaseFx: Effect.sync(() => {
			closed = true;
			urls.clear();
		}),
	};
});
