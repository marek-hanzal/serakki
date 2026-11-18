import { Effect } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** Consumers load media; the URL capability owns signed-access acquisition and renewal. */
export const useMediaUrlFx = <A, E, R>(
	url: MediaUrl,
	consumeFx: (url: string) => Effect.Effect<A, E, R>,
) => (typeof url === "string" ? consumeFx(url) : url.useFx(consumeFx));
