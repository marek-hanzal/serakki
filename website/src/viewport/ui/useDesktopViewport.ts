import { useSyncExternalStore } from "react";

// The existing desktop composition needs 1280px; CSS and hydration share this boundary.
export const desktopMediaQuery = "(min-width: 1280px)";
export const mobileMediaQuery = "(max-width: 1279px)";

const subscribeFn = (notifyFn: () => void) => {
	const query = window.matchMedia(desktopMediaQuery);
	query.addEventListener("change", notifyFn);
	return () => query.removeEventListener("change", notifyFn);
};

export function useDesktopViewport() {
	return useSyncExternalStore(
		subscribeFn,
		() => window.matchMedia(desktopMediaQuery).matches,
		() => false,
	);
}
