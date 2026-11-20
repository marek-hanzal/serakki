// long-file: 268 lines; one dropdown lifetime: floating position, list navigation and choice admission.
import { sortOptionsByLabelFn } from "~/primitive/fn/sortOptionsByLabelFn";
import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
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
	useMemo,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type RefObject,
	type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";
import { match } from "ts-pattern";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";

export namespace useSelectController {
	export interface Option<Value extends string | number> {
		readonly disabled?: boolean;
		readonly description?: ReactNode;
		readonly icon?: LucideIcon;
		readonly label: string;
		readonly trailingLabel?: string;
		readonly value: Value;
	}

	export interface Props<Value extends string | number> {
		readonly disabled?: boolean;
		readonly onChangeFn: (value: Value) => void;
		readonly options: ReadonlyArray<Option<Value>>;
		readonly sortBy?: "label" | false;
		readonly value: Value | undefined;
	}

	export interface Output<Value extends string | number> {
		readonly options: ReadonlyArray<Option<Value>>;
		readonly open: boolean;
		readonly selectedOption: Option<Value> | undefined;
		readonly activeValue: Value | undefined;
		readonly virtualized: boolean;
		readonly virtualOptions: readonly VirtualItem[];
		readonly menuHeight: number;
		readonly measureOptionFn: (node: Element | null) => void;
		readonly floatingStyles: CSSProperties;
		readonly portalRoot: RefObject<HTMLElement | null>;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly chooseFn: (value: Value) => void;
		readonly hoverOptionFn: (value: Value) => void;
		readonly keyDownFn: (event: KeyboardEvent<HTMLButtonElement>) => void;
		readonly blurFn: () => void;
	}
}

/** Owns the dropdown lifetime; the caller's value remains the only selection truth. */
export const useSelectController = <Value extends string | number>({
	disabled = false,
	onChangeFn,
	options: sourceOptions,
	sortBy = false,
	value,
}: useSelectController.Props<Value>): useSelectController.Output<Value> => {
	const options = useMemo(
		() => (sortBy === "label" ? sortOptionsByLabelFn(sourceOptions) : sourceOptions),
		[
			sourceOptions,
			sortBy,
		],
	);
	const [open, setOpenFn] = useState(false);
	const [cursor, setCursorFn] = useState<Value>();
	const scrollToActiveRef = useRef(false);
	const selectedOption = options.find((option) => option.value === value);
	const enabledOptions = options.filter((option) => !option.disabled);
	const activeOption =
		enabledOptions.find((option) => option.value === cursor) ??
		enabledOptions.find((option) => option.value === value) ??
		enabledOptions[0];
	const handleOpenChangeFn = useCallback((nextOpen: boolean) => {
		scrollToActiveRef.current = nextOpen;
		setOpenFn(nextOpen);
		if (!nextOpen) setCursorFn(undefined);
	}, []);
	useLayoutEffect(() => {
		if (disabled) handleOpenChangeFn(false);
	}, [
		disabled,
		handleOpenChangeFn,
	]);
	const { context, elements, floatingStyles, refs, isPositioned } = useFloating({
		middleware: [
			offset(4),
			flip(),
			shift({
				padding: 8,
			}),
			size({
				padding: 8,
				apply: ({ availableHeight, availableWidth, elements, rects }) => {
					elements.floating.style.width = `${Math.min(rects.reference.width, availableWidth)}px`;
					elements.floating.style.maxHeight = `${Math.max(0, Math.min(560, availableHeight))}px`;
				},
			}),
		],
		onOpenChange: handleOpenChangeFn,
		open,
		placement: "bottom-end",
		whileElementsMounted: autoUpdate,
	});
	const virtualized = options.length > 20;
	const getScrollElementFn = useCallback(
		() => elements.floating,
		[
			elements.floating,
		],
	);
	const getOptionKeyFn = useCallback(
		(index: number) => options[index]?.value ?? index,
		[
			options,
		],
	);
	const virtualizer = useVirtualizer({
		count: options.length,
		enabled: open && virtualized,
		getScrollElement: getScrollElementFn,
		getItemKey: getOptionKeyFn,
		estimateSize: () => 48,
		initialRect: {
			width: 0,
			height: 560,
		},
		gap: 4,
		paddingStart: 6,
		paddingEnd: 6,
		overscan: 3,
	});

	useLayoutEffect(() => {
		if (!open || !isPositioned || !scrollToActiveRef.current) return;
		if (virtualized) {
			const index = options.findIndex((option) => option.value === activeOption?.value);
			if (index < 0) return;
			scrollToActiveRef.current = false;
			virtualizer.scrollToIndex(index, {
				align: "auto",
			});
			return;
		}
		const menu = refs.floating.current;
		const active = menu?.querySelector<HTMLElement>(
			'[data-ui="SelectOption"][data-ui-active="true"]',
		);
		if (menu === null || active === undefined || active === null) return;
		scrollToActiveRef.current = false;
		const menuBounds = menu.getBoundingClientRect();
		const activeBounds = active.getBoundingClientRect();
		if (activeBounds.top < menuBounds.top) menu.scrollTop -= menuBounds.top - activeBounds.top;
		else if (activeBounds.bottom > menuBounds.bottom)
			menu.scrollTop += activeBounds.bottom - menuBounds.bottom;
	}, [
		activeOption?.value,
		isPositioned,
		open,
		refs.floating,
		options,
		virtualized,
		virtualizer,
	]);
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			useClick(context, {
				keyboardHandlers: false,
			}),
			useDismiss(context),
		]);
	const portalRoot = useRef<HTMLElement | null>(null);
	const referenceRefFn = useCallback(
		(node: HTMLElement | null) => {
			portalRoot.current = node?.closest<HTMLElement>("[data-ui-portal-root]") ?? null;
			refs.setReference(node);
		},
		[
			refs.setReference,
		],
	);
	const chooseFn = (nextValue: Value) => {
		if (disabled || !open || !enabledOptions.some((option) => option.value === nextValue))
			return;
		const reference = refs.domReference.current;
		if (reference instanceof HTMLElement) reference.focus();
		onChangeFn(nextValue);
		handleOpenChangeFn(false);
	};
	// The trigger keeps focus; Tab closes the portal and follows the form's native order.
	const keyDownFn = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (disabled) return;
		if (open && /^[1-9]$/.test(event.key) && !hasModifierKeyFn(event)) {
			event.preventDefault();
			event.stopPropagation();
			const option = options[Number(event.key) - 1];
			if (option !== undefined) chooseFn(option.value);
			return;
		}
		match(event.key)
			.with("Tab", () => handleOpenChangeFn(false))
			.with("Escape", () => {
				if (!open) return;
				event.preventDefault();
				handleOpenChangeFn(false);
			})
			.with("ArrowDown", "ArrowUp", () => {
				event.preventDefault();
				const index = enabledOptions.findIndex((option) => option === activeOption);
				const offset = event.key === "ArrowDown" ? 1 : -1;
				const nextIndex = open
					? (index + offset + enabledOptions.length) % enabledOptions.length
					: Math.max(0, index);
				setCursorFn(enabledOptions[nextIndex]?.value);
				handleOpenChangeFn(true);
			})
			.with("Enter", " ", () => {
				event.preventDefault();
				if (!open) handleOpenChangeFn(true);
				else if (activeOption !== undefined) chooseFn(activeOption.value);
			})
			.otherwise(() => undefined);
	};
	return {
		options,
		open,
		selectedOption,
		activeValue: activeOption?.value,
		virtualized,
		virtualOptions: virtualizer.getVirtualItems(),
		menuHeight: virtualizer.getTotalSize(),
		measureOptionFn: virtualizer.measureElement,
		floatingStyles,
		portalRoot,
		referenceRefFn,
		menuRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
		hoverOptionFn: (value) => {
			scrollToActiveRef.current = false;
			setCursorFn(value);
		},
		keyDownFn,
		blurFn: () => handleOpenChangeFn(false),
	};
};
