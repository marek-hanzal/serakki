import { useEffect, useEffectEvent, useRef } from "react";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";

/**
 * Routes the form's Discard shortcuts, Escape and plain D, through its existing discard operation.
 * D stays inert while typing and while an Overlay or dialog is open.
 */
export const useStudioDiscardShortcut = ({
	discardEnabled,
	discardFn,
}: {
	readonly discardEnabled: boolean;
	readonly discardFn: () => void | Promise<unknown>;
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
			const anyDialogOpen = document.querySelector('[data-ui$="Dialog"]') !== null;
			const isTypingTarget =
				event.target instanceof HTMLElement &&
				(event.target.matches("input, textarea, select") ||
					event.target.closest('[contenteditable]:not([contenteditable="false"])') !==
						null);
			if (event.key !== "d" || hasModifierKeyFn(event) || isTypingTarget) return;
			if (overlay !== null || anyDialogOpen) return;
			discardOnKeyDownFn(event);
		};
		const onEscapeKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			discardOnKeyDownFn(event);
		};
		window.addEventListener("keydown", onDiscardLetterFn, true);
		window.addEventListener("keydown", onEscapeKeyDownFn);
		return () => {
			window.removeEventListener("keydown", onDiscardLetterFn, true);
			window.removeEventListener("keydown", onEscapeKeyDownFn);
		};
	}, [
		discardEnabled,
	]);
};
