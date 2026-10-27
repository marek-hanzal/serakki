import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

export namespace useGameSaveMenuController {
	export interface Props {
		readonly disabled: boolean;
		readonly loading: boolean;
		readonly onLoadFn: (slot: GameSaveSlotSchema.Type) => void;
	}
	export interface Output {
		readonly open: boolean;
		readonly loadingSlot: GameSaveSlotSchema.Type | undefined;
		readonly triggerRef: RefObject<HTMLButtonElement | null>;
		readonly openFn: () => void;
		readonly closeFn: () => void;
		readonly loadFn: (slot: GameSaveSlotSchema.Type) => void;
	}
}

/** Owns picker presentation; the caller retains load admission and accepted-command settlement. */
export const useGameSaveMenuController = ({
	disabled,
	loading,
	onLoadFn,
}: useGameSaveMenuController.Props): useGameSaveMenuController.Output => {
	const [requestedOpen, setOpenFn] = useState(false);
	const [loadingSlot, setLoadingSlotFn] = useState<GameSaveSlotSchema.Type>();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const previousOpen = useRef(false);
	const open = requestedOpen && (!disabled || loading);
	if (requestedOpen && !open) setOpenFn(false);
	const closeFn = useCallback(() => {
		if (!disabled) setOpenFn(false);
	}, [
		disabled,
	]);
	useLayoutEffect(() => {
		// Picker cleanup precedes revealing the hidden/inert menu; return focus after that DOM commit.
		if (previousOpen.current && !open) triggerRef.current?.focus();
		previousOpen.current = open;
	}, [
		open,
	]);
	return {
		open,
		loadingSlot: loading ? loadingSlot : undefined,
		triggerRef,
		openFn: () => {
			if (!disabled) setOpenFn(true);
		},
		closeFn,
		loadFn: (slot) => {
			if (disabled) return;
			setLoadingSlotFn(slot);
			onLoadFn(slot);
		},
	};
};
