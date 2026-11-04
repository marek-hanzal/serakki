import { useContext, type ComponentPropsWithoutRef, type SyntheticEvent } from "react";
import { useIsPresent } from "motion/react";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

/** Exiting controls retain their visual snapshot, but cannot mutate a shifted draft index. */
export const StudioPanelControls = ({
	children,
	scope,
	...props
}: ComponentPropsWithoutRef<"fieldset"> & {
	readonly scope?: StudioFormPanelsContext.Slot;
}) => {
	const present = useIsPresent();
	const panels = useContext(StudioFormPanelsContext);
	const guardFn = (event: SyntheticEvent) => {
		if (present && (scope === undefined || panels?.isCurrentFn(scope))) return;
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<fieldset
			{...props}
			disabled={!present}
			inert={!present}
			data-ui-present={present}
			onClickCapture={guardFn}
			onPointerDownCapture={guardFn}
			onKeyDownCapture={guardFn}
			onInputCapture={guardFn}
			onChangeCapture={guardFn}
		>
			{children}
		</fieldset>
	);
};
