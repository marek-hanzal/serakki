import { useSyncExternalStore } from "react";

import { desktopMediaQuery } from "~web/site-shell/constant/desktopMediaQuery";

const subscribeFn = (notifyFn: () => void) => {
	const query = window.matchMedia(desktopMediaQuery);
	query.addEventListener("change", notifyFn);
	return () => query.removeEventListener("change", notifyFn);
};

// The public document selects its server snapshot so hydration preserves its HTML.
export function useDesktopViewport(serverDesktop = false) {
	return useSyncExternalStore(
		subscribeFn,
		() => window.matchMedia(desktopMediaQuery).matches,
		() => serverDesktop,
	);
}
