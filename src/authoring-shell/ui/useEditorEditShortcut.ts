import { useEffect, useRef } from "react";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";

const isEditingTextFn = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.matches("input, textarea, select") ||
		target.closest('[contenteditable]:not([contenteditable="false"])') !== null);

/** Clicks the mounted editor Edit action when the unmodified E shortcut is available. */
export const useEditorEditShortcut = () => {
	const editActionRef = useRef<HTMLAnchorElement>(null);

	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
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
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, []);

	return editActionRef;
};
