import { Effect } from "effect";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";
import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

/** One account document shares directory renewal across catalog icons and running Games. */
export const createGameMediaAccessFx = Effect.fn("createGameMediaAccessFx")(function* (
	renewFx: (filename: string) => Effect.Effect<BunnyDirectoryAccessSchema.Type, unknown>,
	readyFx: Effect.Effect<void, unknown> = Effect.void,
) {
	const access = yield* createSignedAccessFx({
		keyFn: (filename: string) => filename,
		readyFx,
		acquireFx: (filenames) =>
			Effect.forEach(filenames, (filename) =>
				renewFx(filename).pipe(
					Effect.flatMap((raw) =>
						Effect.try(() => {
							const grant = BunnyDirectoryAccessSchema.parse(raw),
								directory = new URL(".", filename);
							if (
								grant.prefix !== directory.pathname ||
								new URL(grant.baseUrl).origin !== directory.origin
							)
								throw new Error("Renewal changed the accepted media directory.");
							return grant;
						}),
					),
				),
			),
	});
	return (media: GameDirectoryStorage.Media): Effect.Effect<MediaUrl, unknown> =>
		Effect.gen(function* () {
			const relative = yield* Effect.try(() => {
				const url = new URL(media.url),
					directory = new URL(".", media.filename);
				if (
					// biome-ignore lint/plugin/review-long-condition: Media admission binds the resource URL and signed access to the same directory before passing either to the fetch path.
					url.origin !== directory.origin ||
					!url.pathname.startsWith(directory.pathname) ||
					url.search !== "" ||
					url.hash !== "" ||
					media.access.prefix !== directory.pathname ||
					new URL(media.access.baseUrl).origin !== directory.origin
				)
					throw new Error("Game media escaped its accepted directory.");
				return url.pathname.slice(directory.pathname.length);
			});
			yield* access.seedFx(media.filename, media.access);
			return {
				key: media.url,
				useFx: (consumeFx) =>
					access.useFx(
						media.filename,
						(grant) => consumeFx(`${grant.baseUrl}${relative}`),
						{
							retryRead: true,
						},
					),
			};
		});
});
