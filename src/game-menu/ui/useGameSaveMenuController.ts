import {
	autoUpdate,
	flip,
	offset,
	shift,
	useClick,
	useDismiss,
	useFloating,
	useInteractions,
	type UseInteractionsReturn,
} from "@floating-ui/react";
import { useState, type CSSProperties } from "react";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

export namespace useGameSaveMenuController {
	export interface Props {
		readonly disabled: boolean;
		readonly onLoadFn: (slot: GameSaveSlotSchema.Type) => void;
	}

	export interface Output {
		readonly open: boolean;
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly portalRoot: HTMLElement | undefined;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly loadFn: (slot: GameSaveSlotSchema.Type) => void;
	}
}

/** Owns picker presentation; the caller retains load admission and accepted-command settlement. */
export const useGameSaveMenuController = ({
	disabled,
	onLoadFn,
}: useGameSaveMenuController.Props): useGameSaveMenuController.Output => {
	const [requestedOpen, setOpenFn] = useState(false);
	const open = requestedOpen && !disabled;
	if (requestedOpen && !open) setOpenFn(false);
	const { context, floatingStyles, refs, elements } = useFloating({
		open,
		onOpenChange: setOpenFn,
		placement: "right-start",
		middleware: [
			offset(8),
			flip(),
			shift({
				padding: 12,
			}),
		],
		whileElementsMounted: autoUpdate,
	});
	const { getReferenceProps: getReferencePropsFn, getFloatingProps: getFloatingPropsFn } =
		useInteractions([
			useClick(context, {
				enabled: !disabled,
			}),
			useDismiss(context),
		]);
	const loadFn = (slot: GameSaveSlotSchema.Type) => {
		setOpenFn(false);
		onLoadFn(slot);
	};
	return {
		open,
		floatingStyles,
		referenceRefFn: refs.setReference,
		menuRefFn: refs.setFloating,
		portalRoot:
			elements.domReference?.closest<HTMLElement>('[data-ui="GameShell"]') ?? undefined,
		getReferencePropsFn,
		getFloatingPropsFn,
		loadFn,
	};
};
