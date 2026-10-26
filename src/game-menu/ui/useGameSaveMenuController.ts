import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

export namespace useGameSaveMenuController {
	export interface Props {
		readonly disabled: boolean;
		readonly onLoadFn: (slot: GameSaveSlotSchema.Type) => void;
	}
	export interface Output {
		readonly open: boolean;
		readonly triggerRef: RefObject<HTMLButtonElement | null>;
		readonly openFn: () => void;
		readonly closeFn: () => void;
		readonly loadFn: (slot: GameSaveSlotSchema.Type) => void;
	}
}

/** Owns picker presentation; the caller retains load admission and accepted-command settlement. */
export const useGameSaveMenuController = ({
	disabled,
	onLoadFn,
}: useGameSaveMenuController.Props): useGameSaveMenuController.Output => {
	const [requestedOpen, setOpenFn] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const previousOpen = useRef(false);
	const open = requestedOpen && !disabled;
	if (requestedOpen && !open) setOpenFn(false);
	const closeFn = useCallback(() => setOpenFn(false), []);
	useLayoutEffect(() => {
		// Picker cleanup precedes revealing the hidden/inert menu; return focus after that DOM commit.
		if (previousOpen.current && !open) triggerRef.current?.focus();
		previousOpen.current = open;
	}, [
		open,
	]);
	return {
		open,
		triggerRef,
		openFn: () => {
			if (!disabled) setOpenFn(true);
		},
		closeFn,
		loadFn: (slot) => {
			setOpenFn(false);
			onLoadFn(slot);
		},
	};
};
