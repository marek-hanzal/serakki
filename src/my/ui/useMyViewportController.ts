import { type FocusEvent, useLayoutEffect, useSyncExternalStore } from "react";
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
		const onPointerInputFn = (event: MouseEvent) => {
			if (window.innerWidth >= MyViewportMinimumWidth) return;
			// Stop outside-dismiss before click, and activation whose keydown preceded resize.
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		window.addEventListener("keydown", onKeyDownFn, true);
		window.addEventListener("pointerdown", onPointerInputFn, true);
		window.addEventListener("click", onPointerInputFn, true);
		window.addEventListener("auxclick", onPointerInputFn, true);
		return () => {
			window.removeEventListener("keydown", onKeyDownFn, true);
			window.removeEventListener("pointerdown", onPointerInputFn, true);
			window.removeEventListener("click", onPointerInputFn, true);
			window.removeEventListener("auxclick", onPointerInputFn, true);
		};
	}, []);
	return {
		available,
		onBlurCaptureFn: (event: FocusEvent<HTMLDivElement>) => {
			// Native inert/visibility blur masks the route; it is not a draft dismissal.
			if (window.innerWidth < MyViewportMinimumWidth) event.stopPropagation();
		},
	};
}
