import { useHotkey } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

/** Clicks the mounted Studio Edit action on an unmodified E pressed outside text entry. */
export const useStudioEditShortcut = () => {
	const editActionRef = useRef<HTMLAnchorElement>(null);
	const navigation = useStudioShellNavigation();

	useHotkey(
		"E",
		(event) => {
			if (event.repeat || event.isComposing || !navigation.canNavigateFn()) return;
			const editAction = editActionRef.current;
			if (editAction === null) return;
			event.preventDefault();
			editAction.click();
		},
		{
			enabled: navigation.enabled,
			ignoreInputs: true,
			preventDefault: false,
			stopPropagation: false,
		},
	);

	return editActionRef;
};
