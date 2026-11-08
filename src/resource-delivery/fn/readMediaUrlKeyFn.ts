import { match, P } from "ts-pattern";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export const readMediaUrlKeyFn = (url: MediaUrl): string =>
	match(url)
		.with(P.string, (url) => url)
		.otherwise(({ key }) => key);
