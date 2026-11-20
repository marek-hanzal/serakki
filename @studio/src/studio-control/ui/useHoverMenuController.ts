import {
	safePolygon,
	useClick,
	useDismiss,
	useHover,
	useInteractions,
	type UseInteractionsReturn,
	type Placement,
	type OffsetOptions,
} from "@floating-ui/react";
import type { CSSProperties } from "react";
import { useViewportFloating } from "~/primitive/ui/useViewportFloating";

export namespace useHoverMenuController {
	export interface Props {
		readonly enabled: boolean;
		readonly open: boolean;
		readonly onOpenChangeFn: (open: boolean) => void;
		readonly placement?: Placement;
		readonly offset?: OffsetOptions;
	}

	export interface Output {
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
	}
}

/** Shares pointer handoff and viewport positioning between portaled navigation menus. */
export const useHoverMenuController = ({
	enabled,
	open,
	onOpenChangeFn,
	placement = "bottom-start",
	offset: menuOffset = 6,
}: useHoverMenuController.Props): useHoverMenuController.Output => {
	const { context, floatingStyles, refs } = useViewportFloating({
		open,
		onOpenChangeFn,
		placement,
		offset: menuOffset,
	});
	const hover = useHover(context, {
		enabled,
		move: false,
		// Intent timers can close a later route's menu; keep polygon handoff synchronous.
		handleClose: safePolygon({
			requireIntent: false,
		}),
	});
	const click = useClick(context, {
		enabled,
		keyboardHandlers: false,
	});
	const dismiss = useDismiss(context, {
		enabled,
		ancestorScroll: true,
	});
	const { getReferenceProps: getReferencePropsFn, getFloatingProps: getFloatingPropsFn } =
		useInteractions([
			hover,
			click,
			dismiss,
		]);
	return {
		floatingStyles,
		referenceRefFn: refs.setReference,
		menuRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
	};
};
