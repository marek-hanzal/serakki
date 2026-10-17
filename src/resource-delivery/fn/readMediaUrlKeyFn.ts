import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export const readMediaUrlKeyFn = (url: MediaUrl): string =>
	typeof url === "string" ? url : url.key;
