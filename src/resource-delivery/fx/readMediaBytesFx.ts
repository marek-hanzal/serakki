import { Effect } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

/** Downloads the exact admitted revision while its transport capability is held. */
export const readMediaBytesFx = (media: MediaUrl, fetchFn: typeof fetch = fetch) =>
	useMediaUrlFx(media, (url) =>
		Effect.tryPromise({
			try: async (signal) => {
				const response = await fetchFn(url, {
					signal,
					headers:
						typeof media === "string" || media.etag === undefined
							? undefined
							: {
									"If-Match": media.etag,
								},
				});
				if (!response.ok) {
					const failure = new Error(`Media download failed: ${response.status}`);
					try {
						await response.body?.cancel();
					} catch (cleanup) {
						throw new AggregateError(
							[
								failure,
								cleanup,
							],
							"Media download and response cleanup failed.",
						);
					}
					throw failure;
				}
				return new Uint8Array(await response.arrayBuffer());
			},
			catch: (cause) => cause,
		}),
	);
