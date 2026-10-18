import { readDesktopDownloadPlatformsFn } from "../../desktop-download/fn/readDesktopDownloadPlatformsFn.ts";

/** Public links enter Hub admission; CDN locations are issued only by the protected endpoint. */
export const createMiniDownloadPlatformsFn = (origin = "https://serakki.dev") =>
	readDesktopDownloadPlatformsFn("mini").map((platform) => ({
		...platform,
		href: `${origin.replace(/\/+$/, "")}/my/downloads#${platform.file}`,
		alternativeHref: `${origin.replace(/\/+$/, "")}/my/downloads#${platform.alternativeFile}`,
	}));

export const miniDownloadPlatforms = createMiniDownloadPlatformsFn(
	import.meta.env?.VITE_SERAKKI_APP_ORIGIN,
);
