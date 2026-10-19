import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef } from "react";

import { overlayFocusableSelector } from "~/ui/constant/overlayFocusableSelector";

/** Owns modal keyboard isolation, focus containment, Escape, and focus return. */
export const useOverlayFocus = ({
	onCloseFn,
	restoreFocusFn,
}: {
	readonly onCloseFn: () => void;
	readonly restoreFocusFn?: () => void;
}) => {
	const overlayRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		overlayRef.current?.querySelector<HTMLElement>(overlayFocusableSelector)?.focus();
		return () => {
			// The mounted overlay captures its return policy, including an exact caller-owned lifetime.
			if (restoreFocusFn !== undefined) restoreFocusFn();
			else if (previousFocus?.isConnected === true) previousFocus.focus();
		};
	}, []);

	const onKeyDownFn = (event: ReactKeyboardEvent<HTMLDivElement>) => {
		event.stopPropagation();
		// Start hydrates document itself, so native page hotkeys share this event target.
		event.nativeEvent.stopImmediatePropagation();
		// Keep subsequent page shortcuts inside the modal after Tab reaches either edge.
		if (event.key === "Tab") {
			const controls = Array.from(
				event.currentTarget.querySelectorAll<HTMLElement>(overlayFocusableSelector),
			).filter(
				(control) =>
					!control.matches(":disabled") && control.closest("[hidden], [inert]") === null,
			);
			const first = controls[0];
			const last = controls[controls.length - 1];
			if (
				first === undefined ||
				document.activeElement === event.currentTarget ||
				(event.shiftKey
					? document.activeElement === first
					: document.activeElement === last)
			) {
				event.preventDefault();
				(event.shiftKey ? last : first)?.focus();
			}
		}
		if (event.key !== "Escape") return;
		event.preventDefault();
		onCloseFn();
	};

	return {
		overlayRef,
		onKeyDownFn,
	};
};
