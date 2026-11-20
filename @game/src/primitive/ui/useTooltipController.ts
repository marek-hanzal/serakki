import {
	safePolygon,
	useDismiss,
	useHover,
	useInteractions,
	useTransitionStyles,
	type Placement,
	type UseInteractionsReturn,
} from "@floating-ui/react";
import { useState, type CSSProperties } from "react";
import { useViewportFloating } from "~/primitive/ui/useViewportFloating";

export namespace useTooltipController {
	export interface Props {
		readonly placement?: Placement;
	}

	export interface Output {
		readonly open: boolean;
		readonly mounted: boolean;
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: Element | null) => void;
		readonly tooltipRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
	}
}

/** Owns hover and native positioning resources for the current DOM reference. */
export const useTooltipController = ({
	placement = "top",
}: useTooltipController.Props): useTooltipController.Output => {
	const [open, setOpenFn] = useState(false);
	const { context, floatingStyles, refs } = useViewportFloating({
		open,
		onOpenChangeFn: setOpenFn,
		placement,
		offset: 8,
	});
	// Floating UI retains the positioned portal through exit and reverses interrupted fades.
	const { isMounted: mounted, styles: transitionStyles } = useTransitionStyles(context, {
		duration: {
			open: 100,
			close: 80,
		},
		initial: {
			opacity: 0,
		},
		common: {
			transitionTimingFunction: "ease-out",
		},
	});
	const hover = useHover(context, {
		move: false,
		handleClose: safePolygon(),
	});
	const dismiss = useDismiss(context);
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			hover,
			dismiss,
		]);
	return {
		open,
		mounted,
		floatingStyles: {
			...floatingStyles,
			...transitionStyles,
		},
		referenceRefFn: refs.setReference,
		tooltipRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
	};
};
