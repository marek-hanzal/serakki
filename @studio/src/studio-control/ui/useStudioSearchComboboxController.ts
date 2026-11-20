// long-file: 396 lines; one search draft: query, debounced Fuse matches, result cursor, virtual menu scroll and committed choice share one open lifetime.
import { sortOptionsByLabelFn } from "~/primitive/fn/sortOptionsByLabelFn";
import { match } from "ts-pattern";
import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import {
	autoUpdate,
	flip,
	offset,
	shift,
	size,
	useDismiss,
	useFloating,
	useInteractions,
	type UseInteractionsReturn,
} from "@floating-ui/react";
import {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
} from "react";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";
import { useFuseSearch } from "~/primitive/ui/useFuseSearch";

export namespace useStudioSearchComboboxController {
	export interface Props<Value extends string | number> {
		readonly disabled?: boolean;
		readonly displaySelectedLabel?: boolean;
		readonly missingLabel?: string;
		readonly options: readonly StudioSearchOption<Value>[];
		readonly searchFn?: (query: string) => readonly Value[];
		readonly value: Value;
		readonly sortBy?: "label" | false;
		readonly onBlurFn?: () => void;
		readonly onChangeFn: (value: Value) => void;
		readonly onClearFn?: () => void;
		readonly onInputChangeFn?: (value: string) => void;
	}
	export interface Output<Value extends string | number> {
		readonly selectedOption: StudioSearchOption<Value> | undefined;
		readonly query: string;
		readonly open: boolean;
		readonly matches: readonly StudioSearchOption<Value>[];
		readonly searchPending: boolean;
		readonly activeIndex: number;
		readonly virtualized: boolean;
		readonly virtualOptions: readonly VirtualItem[];
		readonly menuHeight: number;
		readonly floatingStyles: CSSProperties;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly measureOptionFn: (node: Element | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly beginSearchFn: () => void;
		readonly blurFn: () => void;
		readonly updateQueryFn: (query: string) => void;
		readonly keyDownFn: (event: KeyboardEvent<HTMLInputElement>) => void;
		readonly hoverOptionFn: (index: number) => void;
		readonly chooseFn: (option: StudioSearchOption<Value>) => void;
		readonly clearFn: () => void;
	}
}

/** Owns an open search draft, its exact choice capability and the floating menu's DOM lifetime. */
export const useStudioSearchComboboxController = <Value extends string | number>({
	disabled = false,
	displaySelectedLabel = false,
	missingLabel = "Missing selection",
	options,
	searchFn,
	sortBy = "label",
	value,
	onBlurFn,
	onChangeFn,
	onClearFn,
	onInputChangeFn,
}: useStudioSearchComboboxController.Props<Value>): useStudioSearchComboboxController.Output<Value> => {
	const selectedOption = options.find((option) => option.id === value);
	const selectedLabel = displaySelectedLabel
		? (selectedOption?.label ?? (value === "" || value === 0 ? "" : missingLabel))
		: String(value);
	// Undefined is closed; only an open search owns a draft, including the empty query.
	const [search, setSearchFn] = useState<string>();
	const open = search !== undefined && !disabled;
	const query = search === undefined || disabled ? selectedLabel : search;
	const [cursor, setCursorFn] = useState<{
		readonly results: object;
		readonly index: number;
	}>();
	const keyboardScrollPendingRef = useRef(false);
	const committedChooseRef = useRef<((option: StudioSearchOption<Value>) => void) | undefined>(
		undefined,
	);
	const handleOpenChangeFn = useCallback(
		(nextOpen: boolean) => {
			if (nextOpen) {
				if (!disabled) setSearchFn((current) => current ?? "");
			} else {
				committedChooseRef.current = undefined;
				keyboardScrollPendingRef.current = false;
				setSearchFn(undefined);
				setCursorFn(undefined);
			}
		},
		[
			disabled,
		],
	);
	useLayoutEffect(() => {
		if (disabled) handleOpenChangeFn(false);
	}, [
		disabled,
		handleOpenChangeFn,
	]);
	const { context, elements, floatingStyles, refs } = useFloating({
		open,
		onOpenChange: handleOpenChangeFn,
		placement: "bottom-start",
		middleware: [
			offset(4),
			flip(),
			shift({
				padding: 8,
			}),
			size({
				padding: 8,
				apply: ({ availableHeight, elements, rects }) => {
					elements.floating.style.width = `${rects.reference.width}px`;
					elements.floating.style.maxHeight = `${Math.min(560, availableHeight)}px`;
				},
			}),
		],
		whileElementsMounted: autoUpdate,
	});
	const dismiss = useDismiss(context);
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			dismiss,
		]);
	const candidates = useMemo(
		() =>
			searchFn === undefined
				? options.map(
						({
							id,
							terms,
							identityTerms,
							descriptionTerms,
							keywordTerms,
							relatedTerms,
						}) => ({
							identity: id,
							terms,
							identityTerms,
							descriptionTerms,
							keywordTerms,
							relatedTerms,
						}),
					)
				: [],
		[
			options,
			searchFn,
		],
	);
	const searchQuery = useDebouncedSearchQuery(open ? query : "");
	const searchPending = open && query !== searchQuery;
	const matchingIds = useFuseSearch(candidates, searchQuery, searchFn);
	const optionsById = useMemo(
		() =>
			new Map(
				options.map((option) => [
					option.id,
					option,
				]),
			),
		[
			options,
		],
	);
	const matches = useMemo(() => {
		const matchedOptions = matchingIds.flatMap((id) => {
			const option = optionsById.get(id);
			return option === undefined
				? []
				: [
						option,
					];
		});
		return sortBy === "label" ? sortOptionsByLabelFn(matchedOptions) : matchedOptions;
	}, [
		sortBy,
		matchingIds,
		optionsById,
	]);
	const resultKey = useMemo(
		() =>
			JSON.stringify([
				searchQuery,
				matches.map(({ id }) => id),
			]),
		[
			searchQuery,
			matches,
		],
	);
	// Revisiting an earlier query/result order starts a new cursor lifetime too.
	const results = useMemo(
		() => ({}),
		[
			resultKey,
		],
	);
	const activeIndex = cursor?.results === results ? cursor.index : 0;
	// Small result sets retain natural flow; large catalogs mount only the menu viewport.
	const virtualized = matches.length > 20;
	const getScrollElementFn = useCallback(
		() => elements.floating,
		[
			elements.floating,
		],
	);
	const getOptionKeyFn = useCallback(
		(index: number) => matches[index]?.id ?? index,
		[
			matches,
		],
	);
	const virtualizer = useVirtualizer({
		count: matches.length,
		enabled: open && virtualized,
		getScrollElement: getScrollElementFn,
		getItemKey: getOptionKeyFn,
		estimateSize: () => 112,
		gap: 4,
		paddingStart: 6,
		paddingEnd: 6,
		overscan: 3,
	});
	const virtualOptions = virtualizer.getVirtualItems();
	useLayoutEffect(() => {
		if (open && virtualized) virtualizer.scrollToOffset(0);
	}, [
		results,
		open,
		virtualized,
		virtualizer,
	]);
	useLayoutEffect(() => {
		const menu = elements.floating;
		if (!open || menu === null || !keyboardScrollPendingRef.current) return;
		if (virtualized) {
			keyboardScrollPendingRef.current = false;
			virtualizer.scrollToIndex(activeIndex, {
				align: "auto",
			});
			return;
		}
		const activeOption = menu.querySelector<HTMLElement>(
			'[data-ui="StudioSearchComboboxOption"][data-ui-active="true"]',
		);
		if (activeOption === null) return;
		keyboardScrollPendingRef.current = false;
		// Keep keyboard navigation inside the menu; scrollIntoView also moves outer scrollers.
		const viewportTop = menu.getBoundingClientRect().top + menu.clientTop;
		const viewportBottom = viewportTop + menu.clientHeight;
		const optionBounds = activeOption.getBoundingClientRect();
		if (optionBounds.top < viewportTop) {
			menu.scrollTop -= viewportTop - optionBounds.top;
		} else if (optionBounds.bottom > viewportBottom) {
			menu.scrollTop += optionBounds.bottom - viewportBottom;
		}
	}, [
		activeIndex,
		elements.floating,
		open,
		virtualized,
		virtualizer,
	]);

	const chooseFn = useCallback(
		(option: StudioSearchOption<Value>): void => {
			if (committedChooseRef.current !== chooseFn) return;
			if (disabled || !open || searchPending || !matches.includes(option)) return;
			handleOpenChangeFn(false);
			onChangeFn(option.id);
		},
		[
			disabled,
			open,
			matches,
			handleOpenChangeFn,
			onChangeFn,
			searchPending,
		],
	);
	useLayoutEffect(() => {
		// Only the exact committed menu may choose; close and unmount retire this capability.
		committedChooseRef.current = chooseFn;
		return () => {
			committedChooseRef.current = undefined;
		};
	}, [
		chooseFn,
	]);
	const beginSearchFn = () => handleOpenChangeFn(true);
	const clearFn = () => {
		if (disabled || value === "" || value === 0) return;
		handleOpenChangeFn(false);
		onClearFn?.();
	};
	const updateQueryFn = (nextQuery: string) => {
		if (disabled) return;
		keyboardScrollPendingRef.current = false;
		setSearchFn(nextQuery);
		onInputChangeFn?.(nextQuery);
	};

	const blurFn = () => {
		handleOpenChangeFn(false);
		onBlurFn?.();
	};
	const hoverOptionFn = useCallback(
		(index: number) => {
			keyboardScrollPendingRef.current = false;
			setCursorFn({
				results,
				index,
			});
		},
		[
			results,
		],
	);
	const keyDownFn = (event: KeyboardEvent<HTMLInputElement>) => {
		if (disabled || event.nativeEvent.isComposing) return;
		match(event.key)
			.with("Escape", () => {
				// Native search clearing would emit another input and reopen the draft.
				event.preventDefault();
				handleOpenChangeFn(false);
			})
			.with("ArrowDown", "ArrowUp", () => {
				event.preventDefault();
				keyboardScrollPendingRef.current = true;
				handleOpenChangeFn(true);
				setCursorFn((current) => {
					const index = current?.results === results ? current.index : 0;
					const offset = event.key === "ArrowDown" ? 1 : -1;
					return {
						results,
						index:
							matches.length === 0
								? 0
								: (index + offset + matches.length) % matches.length,
					};
				});
			})
			.with("Enter", () => {
				if (!open) return;

				event.preventDefault();
				if (matches[activeIndex] !== undefined) chooseFn(matches[activeIndex]);
			})
			.otherwise(() => undefined);
	};
	return {
		selectedOption,
		query,
		open,
		matches,
		searchPending,
		activeIndex,
		virtualized,
		virtualOptions,
		menuHeight: virtualizer.getTotalSize(),
		floatingStyles,
		referenceRefFn: refs.setReference,
		menuRefFn: refs.setFloating,
		measureOptionFn: virtualizer.measureElement,
		getReferencePropsFn,
		getFloatingPropsFn,
		beginSearchFn,
		blurFn,
		updateQueryFn,
		keyDownFn,
		hoverOptionFn,
		chooseFn,
		clearFn,
	};
};
