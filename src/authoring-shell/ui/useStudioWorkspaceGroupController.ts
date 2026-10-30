import {
	autoUpdate,
	flip,
	offset,
	safePolygon,
	shift,
	useClick,
	useDismiss,
	useFloating,
	useHover,
	useInteractions,
	type UseInteractionsReturn,
} from "@floating-ui/react";
import { useCallback, type CSSProperties } from "react";
import type { StudioWorkspaceGroups } from "~/authoring-shell/constant/StudioWorkspaceGroups";

export namespace useStudioWorkspaceGroupController {
	export interface Props {
		readonly group: StudioWorkspaceGroups.Group;
		readonly enabled: boolean;
		readonly open: boolean;
		readonly onOpenChangeFn: (groupId: StudioWorkspaceGroups.Id, open: boolean) => void;
	}
	export interface Output {
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
	}
}

/** Keeps pointer travel between the rail and its portaled submenu admitted as one hover. */
export const useStudioWorkspaceGroupController = ({
	group,
	enabled,
	open,
	onOpenChangeFn,
}: useStudioWorkspaceGroupController.Props): useStudioWorkspaceGroupController.Output => {
	const changeOpenFn = useCallback(
		(nextOpen: boolean) => onOpenChangeFn(group.id, nextOpen),
		[
			group.id,
			onOpenChangeFn,
		],
	);
	const { context, floatingStyles, refs } = useFloating({
		open,
		onOpenChange: changeOpenFn,
		placement: "right-start",
		strategy: "fixed",
		middleware: [
			offset({
				mainAxis: 10,
				crossAxis: -8,
			}),
			flip({
				padding: 8,
			}),
			shift({
				padding: 8,
			}),
		],
		whileElementsMounted: autoUpdate,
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
