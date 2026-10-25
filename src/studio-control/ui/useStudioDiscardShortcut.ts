import { useEffect, useEffectEvent, useRef } from "react";
import { match } from "ts-pattern";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";

/** Routes the form's Discard shortcuts through its existing discard operation. */
export const useStudioDiscardShortcut = ({
	discardEnabled,
	discardFn,
	letterEnabled = true,
	scope = "page",
}: {
	readonly discardEnabled: boolean;
	readonly discardFn: () => void | Promise<unknown>;
	readonly letterEnabled?: boolean;
	readonly scope?: "page" | "overlay" | "dialog";
}) => {
	const pending = useRef(false);
	const discard = useEffectEvent(discardFn);
	useEffect(() => {
		const discardOnKeyDownFn = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.repeat || event.isComposing) return;
			if (!discardEnabled || pending.current) return;
			event.preventDefault();
			event.stopPropagation();
			pending.current = true;
			void Promise.resolve()
				.then(discard)
				.catch(() => undefined)
				.finally(() => {
					pending.current = false;
				});
		};
		const onDiscardLetterFn = (event: KeyboardEvent) => {
			const overlay = document.querySelector('[data-ui="Overlay"]');
			const dialog = document.querySelector('[data-ui="StudioUnsavedChangesDialog"]');
			const anyDialogOpen = document.querySelector('[data-ui$="Dialog"]') !== null;
			const overlayOwnsTarget =
				event.target instanceof Node && overlay?.contains(event.target) === true;
			const dialogOwnsTarget =
				event.target instanceof Node && dialog?.contains(event.target) === true;
			const isTypingTarget =
				event.target instanceof HTMLElement &&
				(event.target.matches("input, textarea, select") ||
					event.target.closest('[contenteditable]:not([contenteditable="false"])') !==
						null);
			const scopeAllowsDiscard = match(scope)
				.with("page", () => overlay === null && !anyDialogOpen)
				.with("overlay", () => overlayOwnsTarget && !anyDialogOpen)
				.with("dialog", () => dialogOwnsTarget)
				.exhaustive();
			if (
				event.key !== "d" ||
				hasModifierKeyFn(event) ||
				isTypingTarget ||
				!scopeAllowsDiscard
			)
				return;
			discardOnKeyDownFn(event);
		};
		const onEscapeKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || scope !== "page") return;
			discardOnKeyDownFn(event);
		};
		if (letterEnabled) window.addEventListener("keydown", onDiscardLetterFn, true);
		window.addEventListener("keydown", onEscapeKeyDownFn);
		return () => {
			window.removeEventListener("keydown", onDiscardLetterFn, true);
			window.removeEventListener("keydown", onEscapeKeyDownFn);
		};
	}, [
		discardEnabled,
		letterEnabled,
		scope,
	]);
};
