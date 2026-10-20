import { Effect } from "effect";
import { type KeyboardEvent as ReactKeyboardEvent, useLayoutEffect, useMemo, useRef } from "react";

import { overlayFocusableSelector } from "~/ui/constant/overlayFocusableSelector";

const overlaySelector = "[data-ui-overlay-layer]";

// DOM presence, paint order and the explicit confirmation layer own the current input surface.
const readTopOverlayFx = (document: Document, retiring?: HTMLElement) =>
	Effect.sync(() => {
		const overlays = Array.from(document.querySelectorAll<HTMLElement>(overlaySelector)).filter(
			(overlay) =>
				overlay !== retiring &&
				!retiring?.contains(overlay) &&
				overlay.closest("[hidden], [inert]") === null,
		);
		return (
			overlays.findLast((overlay) => overlay.dataset.uiOverlayLayer === "confirmation") ??
			overlays.at(-1)
		);
	});

const readOverlayControlsFx = (overlay: HTMLElement) =>
	Effect.sync(() =>
		Array.from(overlay.querySelectorAll<HTMLElement>(overlayFocusableSelector)).filter(
			(control) =>
				!control.matches(":disabled") &&
				control.closest("[hidden], [inert]") === null &&
				control.closest(overlaySelector) === overlay,
		),
	);

/** Owns modal keyboard isolation, focus containment, Escape, and focus return. */
export const useOverlayFocus = ({
	onCloseFn,
	restoreFocusFn,
}: {
	readonly onCloseFn: () => void;
	readonly restoreFocusFn?: () => void;
}) => {
	const overlayRef = useRef<HTMLDivElement>(null);
	const view = useMemo(
		() => ({
			active: false,
		}),
		[
			onCloseFn,
		],
	);
	useLayoutEffect(() => {
		view.active = true;
		return () => {
			view.active = false;
		};
	}, [
		view,
	]);

	useLayoutEffect(() => {
		const overlay = overlayRef.current;
		if (overlay === null) return;
		const document = overlay.ownerDocument;
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		if (
			Effect.runSync(readTopOverlayFx(document)) === overlay &&
			!overlay.contains(previousFocus)
		)
			(Effect.runSync(readOverlayControlsFx(overlay))[0] ?? overlay).focus();
		return () => {
			const current = document.activeElement;
			// Removing a DOM ancestor also retires its nested surfaces; unrelated foreground/destination focus stays put.
			if (current !== document.body && !overlay.contains(current)) return;
			const remaining = Effect.runSync(readTopOverlayFx(document, overlay));
			if (remaining !== undefined) {
				const controls = Effect.runSync(readOverlayControlsFx(remaining));
				const target =
					previousFocus !== null && controls.includes(previousFocus)
						? previousFocus
						: controls[0];
				(target ?? remaining).focus();
				return;
			}
			// The mounted overlay captures its return policy, including an exact caller-owned lifetime.
			if (restoreFocusFn !== undefined) restoreFocusFn();
			else if (previousFocus?.isConnected === true && !overlay.contains(previousFocus))
				previousFocus.focus();
		};
	}, []);

	const onKeyDownFn = (event: ReactKeyboardEvent<HTMLDivElement>) => {
		const overlay = overlayRef.current;
		if (
			!view.active ||
			overlay === null ||
			!overlay.isConnected ||
			event.currentTarget !== overlay
		)
			return;
		event.stopPropagation();
		// Start hydrates document itself, so native page hotkeys share this event target.
		event.nativeEvent.stopImmediatePropagation();
		if (Effect.runSync(readTopOverlayFx(overlay.ownerDocument)) !== overlay) {
			event.preventDefault();
			return;
		}
		// Keep subsequent page shortcuts inside the modal after Tab reaches either edge.
		if (event.key === "Tab") {
			const controls = Effect.runSync(readOverlayControlsFx(overlay));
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
				const target = event.shiftKey ? last : first;
				(target ?? overlay).focus();
			}
		}
		if (event.key !== "Escape") return;
		event.preventDefault();
		if (event.repeat || event.nativeEvent.isComposing) return;
		onCloseFn();
	};

	return {
		overlayRef,
		onKeyDownFn,
	};
};
