import { useLayoutEffect, useRef } from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";

const isEditingTextFn = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.matches("input, textarea, select") ||
		target.closest('[contenteditable]:not([contenteditable="false"])') !== null);

/** Clicks the mounted Studio Edit action when the unmodified E shortcut is available. */
export const useStudioEditShortcut = () => {
	const editActionRef = useRef<HTMLAnchorElement>(null);
	const navigation = useStudioShellNavigation();

	useLayoutEffect(() => {
		let active = true;
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (!active || !navigation.enabled || !navigation.canNavigateFn()) return;
			if (
				event.defaultPrevented ||
				event.repeat ||
				event.isComposing ||
				hasModifierKeyFn(event)
			)
				return;
			if (
				event.key.toLocaleLowerCase() !== "e" ||
				isEditingTextFn(event.target) ||
				editActionRef.current === null
			)
				return;

			event.preventDefault();
			editActionRef.current.click();
		};

		window.addEventListener("keydown", onKeyDownFn);
		return () => {
			active = false;
			window.removeEventListener("keydown", onKeyDownFn);
		};
	}, [
		navigation,
	]);

	return editActionRef;
};
