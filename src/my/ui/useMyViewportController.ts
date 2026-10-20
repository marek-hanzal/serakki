import { useLayoutEffect, useSyncExternalStore } from "react";
import { MyViewportMinimumWidth } from "~/my/constant/MyViewportMinimumWidth";

const subscribeFn = (notifyFn: () => void) => {
	window.addEventListener("resize", notifyFn);
	return () => window.removeEventListener("resize", notifyFn);
};

/** Masks the retained route and stops its global shortcuts while the window cannot present it. */
export function useMyViewportController() {
	const available = useSyncExternalStore(
		subscribeFn,
		() => window.innerWidth >= MyViewportMinimumWidth,
		() => false,
	);
	useLayoutEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (window.innerWidth >= MyViewportMinimumWidth) return;
			// Enter/Space may activate a focused portal outside the inert route. Browser shortcuts
			// keep their defaults; hidden application listeners receive no key.
			if (event.key === "Enter" || event.key === " ") event.preventDefault();
			event.stopImmediatePropagation();
		};
		const onClickFn = (event: MouseEvent) => {
			if (window.innerWidth >= MyViewportMinimumWidth) return;
			// This also rejects a native activation completed after its keydown preceded resize.
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		window.addEventListener("keydown", onKeyDownFn, true);
		window.addEventListener("click", onClickFn, true);
		window.addEventListener("auxclick", onClickFn, true);
		return () => {
			window.removeEventListener("keydown", onKeyDownFn, true);
			window.removeEventListener("click", onClickFn, true);
			window.removeEventListener("auxclick", onClickFn, true);
		};
	}, []);
	return {
		available,
	};
}
