import type { PropsWithChildren, SyntheticEvent } from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

/** Locks a form body while its Save runs or the Shell blocks navigation. */
export const StudioFormLock = ({
	saving,
	children,
}: PropsWithChildren<{
	readonly saving: boolean;
}>) => {
	const navigation = useStudioShellNavigation();
	const locked = saving || !navigation.enabled;
	const blockSavingInteractionFn = (event: SyntheticEvent<HTMLFieldSetElement>) => {
		if (!saving && navigation.canNavigateFn()) return;
		// React capture follows owned portals outside the native disabled fieldset.
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<fieldset
			className="contents"
			disabled={locked}
			inert={locked}
			onClickCapture={blockSavingInteractionFn}
			onKeyDownCapture={blockSavingInteractionFn}
		>
			{children}
		</fieldset>
	);
};
