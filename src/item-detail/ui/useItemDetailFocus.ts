import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import type { ItemDetailState } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { overlayFocusableSelector } from "~/ui/constant/overlayFocusableSelector";

export namespace useItemDetailFocus {
	export interface Props {
		readonly phase: Exclude<
			ItemDetailState,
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
		// Focus must not scroll a scaled embedded viewport or its parent document.
		overlay?.querySelector<HTMLElement>(overlayFocusableSelector)?.focus({
			preventScroll: true,
		});
		return () => {
			if (!isCurrentFn() || !restoreFocusRef.current) return;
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
		overlay?.querySelector<HTMLElement>(overlayFocusableSelector)?.focus({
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
