import { useSyncExternalStore } from "react";

// Public web compositions share this desktop boundary with CSS and hydration.
export const desktopMediaQuery = "(min-width: 1280px)";
export const mobileMediaQuery = "(max-width: 1279px)";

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
