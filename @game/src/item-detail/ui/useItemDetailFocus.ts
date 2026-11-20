import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { overlayFocusableSelector } from "~/primitive/constant/overlayFocusableSelector";

export namespace useItemDetailFocus {
	export interface Props {
		readonly phase: Exclude<
			ItemDetailControl.State,
			{
				readonly phase: "closed";
			}
		>["phase"];
		readonly origin: HTMLElement | null;
		readonly restoreFocus: boolean;
		readonly focusKey: string;
	}

	export interface Output {
		readonly overlayRef: RefObject<HTMLDivElement | null>;
	}
}

/** Owns the deliberate modal focus handoff and return lifecycle. */
export const useItemDetailFocus = ({
	phase,
	origin,
	restoreFocus,
	focusKey,
}: useItemDetailFocus.Props): useItemDetailFocus.Output => {
	const { isCurrentFn } = useItemDetailControl();
	const overlayRef = useRef<HTMLDivElement>(null);
	const originRef = useRef(origin);
	const restoreFocusRef = useRef(restoreFocus);
	useLayoutEffect(() => {
		originRef.current = origin;
		restoreFocusRef.current = restoreFocus;
	}, [
		origin,
		restoreFocus,
	]);

	useEffect(() => {
		const overlay = overlayRef.current;
		if (overlay === null) return;
		const document = overlay.ownerDocument;
		// Focus must not scroll a scaled embedded viewport or its parent document.
		overlay.querySelector<HTMLElement>(overlayFocusableSelector)?.focus({
			preventScroll: true,
		});
		return () => {
			if (!isCurrentFn() || !restoreFocusRef.current) return;
			const current = document.activeElement;
			if (current !== document.body && !overlay.contains(current)) return;
			const latestOrigin = originRef.current;
			// biome-ignore-start lint/plugin/review-long-condition: Restore the previous Board target only while it remains connected, interactive, and visible after Detail closes.
			if (
				latestOrigin !== null &&
				latestOrigin.isConnected &&
				latestOrigin.matches(overlayFocusableSelector) &&
				!latestOrigin.hidden &&
				latestOrigin.closest("[inert]") === null &&
				latestOrigin.style.display !== "none" &&
				latestOrigin.style.visibility !== "hidden" &&
				latestOrigin.style.pointerEvents !== "none"
			) {
				latestOrigin.focus({
					preventScroll: true,
				});
				return;
			}
			// biome-ignore-end lint/plugin/review-long-condition: Previous-target focus eligibility ends here.
			document.querySelector<HTMLElement>('[data-ui="GameShell"]')?.focus({
				preventScroll: true,
			});
		};
	}, [
		isCurrentFn,
	]);

	useEffect(() => {
		if (phase !== "open") return;
		const overlay = overlayRef.current;
		if (overlay === null) return;
		const document = overlay.ownerDocument;
		// A live Item replacement or enter completion cannot take focus from a foreground picker.
		if (document.activeElement !== document.body && !overlay.contains(document.activeElement))
			return;
		overlay.querySelector<HTMLElement>(overlayFocusableSelector)?.focus({
			preventScroll: true,
		});
	}, [
		focusKey,
		phase,
	]);

	return {
		overlayRef,
	};
};
