import { useSyncExternalStore } from "react";

import { desktopMediaQuery } from "~studio/ui/constant/desktopMediaQuery";

const subscribeFn = (notifyFn: () => void) => {
	const query = window.matchMedia(desktopMediaQuery);
	query.addEventListener("change", notifyFn);
	return () => query.removeEventListener("change", notifyFn);
};

// A native root supplies its own server snapshot so hydration preserves its HTML.
export function useDesktopViewport(serverDesktop = false) {
	return useSyncExternalStore(
		subscribeFn,
		() => window.matchMedia(desktopMediaQuery).matches,
		() => serverDesktop,
	);
}
