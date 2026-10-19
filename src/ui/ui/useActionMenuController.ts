import {
	autoUpdate,
	flip,
	offset,
	shift,
	size,
	useClick,
	useDismiss,
	useFloating,
	useInteractions,
	type UseInteractionsReturn,
} from "@floating-ui/react";
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

export namespace useActionMenuController {
	export interface Props {
		readonly options: readonly ActionMenuOption[];
	}

	export interface Output {
		readonly open: boolean;
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly chooseFn: (option: ActionMenuOption) => void;
	}
}

/** Owns the open menu's choice lifetime; accepted actions keep their caller-owned settlement. */
export const useActionMenuController = ({
	options,
}: useActionMenuController.Props): useActionMenuController.Output => {
	const [open, setOpenFn] = useState(false);
	const committedChooseRef = useRef<((option: ActionMenuOption) => void) | undefined>(undefined);
	const handleOpenChangeFn = useCallback((nextOpen: boolean) => {
		if (!nextOpen) committedChooseRef.current = undefined;
		setOpenFn(nextOpen);
	}, []);
	const { context, floatingStyles, refs } = useFloating({
		open,
		onOpenChange: handleOpenChangeFn,
		placement: "bottom-end",
		whileElementsMounted: autoUpdate,
		middleware: [
			offset(6),
			flip(),
			shift({
				padding: 8,
			}),
			size({
				padding: 8,
				apply: ({ availableHeight, elements }) => {
					elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
				},
			}),
		],
	});
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			useClick(context),
			useDismiss(context),
		]);
	const chooseFn = useCallback(
		(option: ActionMenuOption) => {
			if (committedChooseRef.current !== chooseFn) return;
			if (!open || option.disabled || !options.includes(option)) return;
			handleOpenChangeFn(false);
			option.onSelectFn();
		},
		[
			open,
			options,
			handleOpenChangeFn,
		],
	);
	useLayoutEffect(() => {
		// Composed content can publish new actions while an old button click is already queued.
		committedChooseRef.current = chooseFn;
		return () => {
			committedChooseRef.current = undefined;
		};
	}, [
		chooseFn,
	]);
	return {
		open,
		floatingStyles,
		referenceRefFn: refs.setReference,
		menuRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
	};
};
