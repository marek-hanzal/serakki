import { useContext, type ComponentPropsWithoutRef, type SyntheticEvent } from "react";
import { useIsPresent } from "motion/react";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

/** Exiting controls retain their visual snapshot, but cannot mutate a shifted draft index. */
export const StudioPanelControls = ({
	children,
	scope,
	onWheelCapture: onWheelCaptureFn,
	...props
}: ComponentPropsWithoutRef<"fieldset"> & {
	readonly scope?: StudioFormPanelsContext.Slot;
}) => {
	const present = useIsPresent();
	const panels = useContext(StudioFormPanelsContext);
	const acceptsEventsFn = () =>
		present && (scope === undefined || panels?.isCurrentFn(scope) === true);
	const guardFn = (event: SyntheticEvent) => {
		if (acceptsEventsFn()) return;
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
			onWheelCapture={(event) => {
				// Retired controls leave native scrolling available.
				if (acceptsEventsFn()) onWheelCaptureFn?.(event);
				else event.stopPropagation();
			}}
		>
			{children}
		</fieldset>
	);
};
