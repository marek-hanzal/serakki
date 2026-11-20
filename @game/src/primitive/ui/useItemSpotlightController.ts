// long-file: 325 lines; one Spotlight session: query, fuzzy results, virtual cursor, selection and focus return share one lifecycle.
import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import { Effect } from "effect";
import {
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { sortOptionsByLabelFn } from "~/primitive/fn/sortOptionsByLabelFn";
import { readTopOverlayFx } from "~/primitive/fx/readTopOverlayFx";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";
import { useFuseSearch } from "~/primitive/ui/useFuseSearch";

export namespace useItemSpotlightController {
	export interface Option {
		readonly artwork: ReactNode;
		readonly disabled?: boolean;
		readonly disabledReason?: ReactNode;
		readonly itemUid: IdSchema.Type;
		readonly label: string;
		readonly secondary?: string;
		readonly terms: ReadonlyArray<string>;
		readonly identityTerms?: ReadonlyArray<string>;
		readonly descriptionTerms?: ReadonlyArray<string>;
		readonly keywordTerms?: ReadonlyArray<string>;
	}

	export interface Props {
		readonly canRestoreFocusFn?: () => boolean;
		readonly onCloseFn: () => void;
		readonly onQueryChangeFn?: (query: string) => void;
		readonly onSelectItemFn: (itemUid: IdSchema.Type) => void;
		readonly options: ReadonlyArray<Option>;
		readonly resultLimit?: number;
		readonly searchFn?: (query: string) => readonly IdSchema.Type[];
		readonly sortBy?: "label" | false;
	}

	export interface SelectItemProps {
		readonly index: number;
		readonly itemUid: IdSchema.Type;
	}

	export interface Output {
		readonly pickerRef: RefObject<HTMLDivElement | null>;
		readonly inputRef: RefObject<HTMLInputElement | null>;
		readonly virtualized: boolean;
		readonly virtualRows: readonly VirtualItem[];
		readonly resultsHeight: number;
		readonly measureRowFn: (node: Element | null) => void;
		readonly resultsRef: RefObject<HTMLDivElement | null>;
		readonly navigateSelectionFn: (index: number) => void;
		readonly onKeyDownFn: (event: KeyboardEvent<HTMLDivElement>) => void;
		readonly query: string;
		readonly searchPending: boolean;
		readonly requestSelectedFn: () => void;
		readonly results: ReadonlyArray<Option>;
		readonly selectItemFn: (props: SelectItemProps) => void;
		readonly selectedIndex: number;
		readonly setSelectedIndexFn: (index: number) => void;
		readonly updateQueryFn: (query: string) => void;
	}
}

/** Owns query, selection, open autofocus, Escape close, and focus return for one item Spotlight. */
export const useItemSpotlightController = ({
	canRestoreFocusFn,
	onCloseFn,
	onQueryChangeFn,
	onSelectItemFn,
	options,
	resultLimit,
	sortBy = false,
	searchFn,
}: useItemSpotlightController.Props): useItemSpotlightController.Output => {
	const pickerRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const resultsRef = useRef<HTMLDivElement>(null);
	const keyboardScrollPendingRef = useRef(false);
	const [query, setQueryFn] = useState("");
	const [cursor, setCursorFn] = useState<{
		readonly results: object;
		readonly index: number;
	}>();
	const committedSelectRef = useRef<useItemSpotlightController.Output["selectItemFn"]>(undefined);
	const candidates = useMemo(
		() =>
			searchFn === undefined
				? options.map(
						({ itemUid, terms, identityTerms, descriptionTerms, keywordTerms }) => ({
							identity: itemUid,
							terms,
							identityTerms,
							descriptionTerms,
							keywordTerms,
						}),
					)
				: [],
		[
			options,
			searchFn,
		],
	);
	const searchQuery = useDebouncedSearchQuery(query);
	const searchPending = query !== searchQuery;
	const matchingIds = useFuseSearch(candidates, searchQuery, searchFn);
	const optionsById = useMemo(
		() =>
			new Map(
				options.map((option) => [
					option.itemUid,
					option,
				]),
			),
		[
			options,
		],
	);
	const results = useMemo(() => {
		const matchingOptions = matchingIds.flatMap((itemUid) => {
			const option = optionsById.get(itemUid);
			return option === undefined
				? []
				: [
						option,
					];
		});
		const orderedOptions =
			sortBy === "label" ? sortOptionsByLabelFn(matchingOptions) : matchingOptions;
		return resultLimit === undefined ? orderedOptions : orderedOptions.slice(0, resultLimit);
	}, [
		matchingIds,
		optionsById,
		resultLimit,
		sortBy,
	]);
	const resultKey = JSON.stringify([
		searchQuery,
		results.map(({ itemUid }) => itemUid),
	]);
	// A new query or result order retires its cursor, even when an earlier order returns.
	const resultSet = useMemo(
		() => ({}),
		[
			resultKey,
		],
	);
	const selectedIndex = cursor?.results === resultSet ? cursor.index : 0;
	const virtualized = results.length > 20;
	const getScrollElementFn = useCallback(() => resultsRef.current, []);
	const getItemKeyFn = useCallback(
		(index: number) => results[index]?.itemUid ?? index,
		[
			results,
		],
	);
	const virtualizer = useVirtualizer({
		count: results.length,
		enabled: virtualized,
		getScrollElement: getScrollElementFn,
		getItemKey: getItemKeyFn,
		estimateSize: () => 112,
		gap: 4,
		overscan: 3,
		initialRect: {
			width: 0,
			height: 416,
		},
	});
	useLayoutEffect(() => {
		if (virtualized) virtualizer.scrollToOffset(0);
	}, [
		resultSet,
		virtualized,
		virtualizer,
	]);
	const setSelectedIndexFn = useCallback(
		(index: number) => {
			setCursorFn({
				results: resultSet,
				index,
			});
		},
		[
			resultSet,
		],
	);
	const updateQueryFn = (value: string) => {
		keyboardScrollPendingRef.current = true;
		setQueryFn(value);
		setCursorFn(undefined);
		onQueryChangeFn?.(value);
	};
	const navigateSelectionFn = (index: number) => {
		keyboardScrollPendingRef.current = true;
		setSelectedIndexFn(index);
	};
	useLayoutEffect(() => {
		const menu = resultsRef.current;
		if (menu === null || searchPending || !keyboardScrollPendingRef.current) return;
		if (virtualized) {
			keyboardScrollPendingRef.current = false;
			virtualizer.scrollToIndex(selectedIndex, {
				align: "auto",
			});
			return;
		}
		const selected = menu.querySelector<HTMLElement>('[data-ui-selected="true"]');
		if (selected === null) return;
		keyboardScrollPendingRef.current = false;
		// Scroll only the result list; scrollIntoView can also move the underlying page.
		const top = menu.getBoundingClientRect().top + menu.clientTop;
		const bottom = top + menu.clientHeight;
		const bounds = selected.getBoundingClientRect();
		if (bounds.top < top) menu.scrollTop -= top - bounds.top;
		else if (bounds.bottom > bottom) menu.scrollTop += bounds.bottom - bottom;
	}, [
		results,
		searchPending,
		selectedIndex,
		virtualized,
		virtualizer,
	]);
	const selectItemFn = useCallback(
		({ index, itemUid }: useItemSpotlightController.SelectItemProps) => {
			if (committedSelectRef.current !== selectItemFn || searchPending) return;
			const option = results[index];
			if (option?.itemUid !== itemUid || option.disabled === true) return;
			setSelectedIndexFn(index);
			onSelectItemFn(itemUid);
		},
		[
			onSelectItemFn,
			results,
			searchPending,
			setSelectedIndexFn,
		],
	);
	useLayoutEffect(() => {
		// A queued result event may outlive publication of its rendered catalog or the whole picker.
		committedSelectRef.current = selectItemFn;
		return () => {
			committedSelectRef.current = undefined;
		};
	}, [
		selectItemFn,
	]);
	const requestSelectedFn = () => {
		const selected = results[selectedIndex];
		if (selected === undefined) return;
		selectItemFn({
			index: selectedIndex,
			itemUid: selected.itemUid,
		});
	};
	const onKeyDownFn = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== "Escape") return;
		event.preventDefault();
		event.stopPropagation();
		onCloseFn();
	};

	const canReturnFocusFn = useEffectEvent(() => canRestoreFocusFn?.() !== false);
	useEffect(() => {
		const picker = pickerRef.current;
		const input = inputRef.current;
		if (picker === null || input === null) return;
		const document = picker.ownerDocument;
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const foreground = Effect.runSync(readTopOverlayFx(document));
		if (
			(foreground === undefined || foreground.contains(picker)) &&
			!picker.contains(previousFocus) &&
			!input.matches(":disabled") &&
			input.closest("[hidden], [inert]") === null
		)
			input.focus();
		return () => {
			const current = document.activeElement;
			if (current !== document.body && !picker.contains(current)) return;
			const remaining = Effect.runSync(readTopOverlayFx(document, picker));
			if (remaining !== undefined && !remaining.contains(previousFocus)) return;
			if (
				// biome-ignore lint/plugin/review-long-condition: Focus return requires the same saved node to remain connected, usable and outside the closing picker.
				canReturnFocusFn() &&
				previousFocus?.isConnected === true &&
				!picker.contains(previousFocus) &&
				!previousFocus.matches(":disabled") &&
				previousFocus.closest("[hidden], [inert]") === null
			)
				previousFocus.focus();
		};
		// One mount owns its opener; passive cleanup lets parent layout guards retire before focus returns.
	}, []);

	return {
		virtualized,
		virtualRows: virtualizer.getVirtualItems(),
		resultsHeight: virtualizer.getTotalSize(),
		measureRowFn: virtualizer.measureElement,
		pickerRef,
		inputRef,
		resultsRef,
		navigateSelectionFn,
		onKeyDownFn,
		query,
		searchPending,
		requestSelectedFn,
		results,
		selectItemFn,
		selectedIndex,
		setSelectedIndexFn,
		updateQueryFn,
	};
};
