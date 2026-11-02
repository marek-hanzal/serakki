import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

export namespace useStudioCollectionSelectorController {
	export interface FocusRequest {
		readonly index: number;
		readonly attempt: number;
	}

	export interface Props {
		readonly count: number;
		readonly itemLabelFn: (index: number) => string;
		readonly itemMetaFn?: (index: number) => string | undefined;
		readonly itemRelatedSearchTermsFn?: (index: number) => ReadonlyArray<string>;
		readonly itemSearchTermsFn?: (index: number) => ReadonlyArray<string>;
		readonly initialSelectedIndex?: number;
		readonly selectedIndex?: number;
		readonly onAddFn?: () => void;
		readonly addOptions?: readonly ActionMenuOption[];
		readonly onDuplicateFn?: (activeIndex: number) => void;
		readonly onRemoveFn?: (activeIndex: number) => void;
		readonly onSelectedIndexChangeFn?: (index: number) => void;
		readonly removeDisabled?: boolean;
		readonly focusRequest?: FocusRequest;
	}

	export interface Output {
		readonly activeIndex: number | undefined;
		readonly navigationRef: RefObject<HTMLElement | null>;
		readonly searchOptions: readonly StudioSearchOption[];
		readonly appendOptions: readonly ActionMenuOption[] | undefined;
		readonly selectIndexFn: (index: number) => void;
		readonly addFn: () => void;
		readonly duplicateFn: () => void;
		readonly removeFn: () => void;
	}
}

/** Owns selection intent; collection data and synchronous mutations remain with the caller. */
export const useStudioCollectionSelectorController = ({
	count,
	itemLabelFn,
	itemMetaFn,
	itemRelatedSearchTermsFn,
	itemSearchTermsFn,
	initialSelectedIndex = 0,
	selectedIndex,
	onAddFn,
	addOptions,
	onDuplicateFn,
	onRemoveFn,
	onSelectedIndexChangeFn,
	removeDisabled = false,
	focusRequest,
}: useStudioCollectionSelectorController.Props): useStudioCollectionSelectorController.Output => {
	const [internalSelectedIndex, setSelectedIndexFn] = useState(initialSelectedIndex);
	const controlled = selectedIndex !== undefined;
	const navigationRef = useRef<HTMLElement | null>(null);
	const selectIndexFn = (index: number) => {
		if (!controlled) setSelectedIndexFn(index);
		onSelectedIndexChangeFn?.(index);
	};
	// Validation requests focus once; subsequent user selection still owns the edited entry.
	useLayoutEffect(() => {
		if (!controlled && focusRequest !== undefined) setSelectedIndexFn(focusRequest.index);
	}, [
		controlled,
		focusRequest?.index,
		focusRequest?.attempt,
	]);
	const activeIndex =
		count === 0
			? undefined
			: Math.max(0, Math.min(selectedIndex ?? internalSelectedIndex, count - 1));
	const searchOptions = Array.from(
		{
			length: count,
		},
		(_, index) => {
			const label = itemLabelFn(index);
			const meta = itemMetaFn?.(index);
			return {
				id: String(index),
				relatedTerms: itemRelatedSearchTermsFn?.(index),
				label,
				...(meta === undefined
					? {}
					: {
							meta,
						}),
				terms: [
					label,
					...(meta === undefined
						? []
						: [
								meta,
							]),
					...(itemSearchTermsFn?.(index) ?? []),
				],
			};
		},
	);
	const appendOptions = addOptions?.map((option) => ({
		...option,
		onSelectFn: () => {
			option.onSelectFn();
			selectIndexFn(count);
		},
	}));
	const addFn = () => {
		if (onAddFn === undefined) return;
		onAddFn();
		selectIndexFn(count);
	};
	const duplicateFn = () => {
		if (onDuplicateFn === undefined || activeIndex === undefined) return;
		onDuplicateFn(activeIndex);
		selectIndexFn(activeIndex + 1);
	};
	const removeFn = () => {
		if (onRemoveFn === undefined || removeDisabled || activeIndex === undefined) return;
		// The trash can become disabled with the last row; move focus before retiring it.
		const navigation = navigationRef.current;
		const target =
			navigation?.querySelector<HTMLElement>(
				'[data-ui="StudioCollectionAdd"]:not(:disabled)',
			) ??
			(count > 1
				? navigation?.querySelector<HTMLElement>(
						'[data-ui="StudioSearchComboboxInput"]:not(:disabled)',
					)
				: undefined);
		target?.focus();
		onRemoveFn(activeIndex);
		selectIndexFn(Math.max(0, activeIndex - 1));
	};
	return {
		activeIndex,
		navigationRef,
		searchOptions,
		appendOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
	};
};
