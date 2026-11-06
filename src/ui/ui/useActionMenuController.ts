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
import {
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
} from "react";
import { match } from "ts-pattern";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

export namespace useActionMenuController {
	export interface Props {
		readonly options: readonly ActionMenuOption[];
	}

	export interface Output {
		readonly open: boolean;
		readonly activeId: string | undefined;
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly chooseFn: (option: ActionMenuOption) => void;
		readonly hoverOptionFn: (id: string) => void;
		readonly keyDownFn: (event: KeyboardEvent<HTMLButtonElement>) => void;
		readonly blurFn: () => void;
	}
}

/** Owns the open menu's choice lifetime; accepted actions keep their caller-owned settlement. */
export const useActionMenuController = ({
	options,
}: useActionMenuController.Props): useActionMenuController.Output => {
	const [open, setOpenFn] = useState(false);
	const [cursor, setCursorFn] = useState<string>();
	const keyboardScrollPendingRef = useRef(false);
	const enabledOptions = options.filter((option) => !option.disabled);
	const activeOption = enabledOptions.find((option) => option.id === cursor) ?? enabledOptions[0];
	const committedChooseRef = useRef<((option: ActionMenuOption) => void) | undefined>(undefined);
	const handleOpenChangeFn = useCallback((nextOpen: boolean) => {
		if (!nextOpen) {
			committedChooseRef.current = undefined;
			keyboardScrollPendingRef.current = false;
			setCursorFn(undefined);
		}
		setOpenFn(nextOpen);
	}, []);
	const { context, floatingStyles, refs, elements } = useFloating({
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
	useLayoutEffect(() => {
		const menu = elements.floating;
		if (!open || menu === null || !keyboardScrollPendingRef.current) return;
		const activeElement = menu.querySelector<HTMLElement>(
			'[data-ui="ActionMenuOption"][data-ui-active="true"]',
		);
		if (activeElement === null) return;
		keyboardScrollPendingRef.current = false;
		// Move only the menu; scrollIntoView would also move the authoring form behind it.
		const viewportTop = menu.getBoundingClientRect().top + menu.clientTop;
		const viewportBottom = viewportTop + menu.clientHeight;
		const optionBounds = activeElement.getBoundingClientRect();
		if (optionBounds.top < viewportTop) {
			menu.scrollTop -= viewportTop - optionBounds.top;
		} else if (optionBounds.bottom > viewportBottom) {
			menu.scrollTop += optionBounds.bottom - viewportBottom;
		}
	}, [
		activeOption?.id,
		elements.floating,
		open,
	]);
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			useClick(context, {
				keyboardHandlers: false,
			}),
			useDismiss(context),
		]);
	const chooseFn = useCallback(
		(option: ActionMenuOption) => {
			if (committedChooseRef.current !== chooseFn) return;
			if (!open || option.disabled || !options.includes(option)) return;
			const reference = refs.domReference.current;
			if (reference instanceof HTMLElement) reference.focus();
			handleOpenChangeFn(false);
			option.onSelectFn();
		},
		[
			open,
			options,
			handleOpenChangeFn,
			refs.domReference,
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
	// Menu choices keep focus on the trigger so closing never strands it in a retired portal.
	const keyDownFn = (event: KeyboardEvent<HTMLButtonElement>) => {
		match(event.key)
			.with("Tab", () => handleOpenChangeFn(false))
			.with("Escape", () => {
				if (!open) return;
				event.preventDefault();
				handleOpenChangeFn(false);
			})
			.with("ArrowDown", "ArrowUp", () => {
				event.preventDefault();
				keyboardScrollPendingRef.current = true;
				const index = enabledOptions.findIndex((option) => option === activeOption);
				const offset = event.key === "ArrowDown" ? 1 : -1;
				const nextIndex = open
					? (index + offset + enabledOptions.length) % enabledOptions.length
					: Math.max(0, index);
				setCursorFn(enabledOptions[nextIndex]?.id);
				handleOpenChangeFn(true);
			})
			.with("Enter", " ", () => {
				event.preventDefault();
				if (event.repeat) return;
				if (!open) handleOpenChangeFn(true);
				else if (activeOption !== undefined) chooseFn(activeOption);
			})
			.otherwise(() => undefined);
	};
	return {
		open,
		activeId: activeOption?.id,
		floatingStyles,
		referenceRefFn: refs.setReference,
		menuRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
		hoverOptionFn: (id) => {
			keyboardScrollPendingRef.current = false;
			setCursorFn(id);
		},
		keyDownFn,
		blurFn: () => handleOpenChangeFn(false),
	};
};
