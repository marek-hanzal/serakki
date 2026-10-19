import { useLayoutEffect, useState } from "react";
import type { EditorSearchOption } from "~/editor-control/type/EditorSearchOption";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

export namespace useEditorCollectionSelectorController {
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
		readonly onAddFn?: () => void;
		readonly addOptions?: readonly ActionMenuOption[];
		readonly onDuplicateFn?: (activeIndex: number) => void;
		readonly onRemoveFn?: (activeIndex: number) => void;
		readonly removeDisabled?: boolean;
		readonly focusRequest?: FocusRequest;
	}

	export interface Output {
		readonly activeIndex: number | undefined;
		readonly searchOptions: readonly EditorSearchOption[];
		readonly appendOptions: readonly ActionMenuOption[] | undefined;
		readonly selectIndexFn: (index: number) => void;
		readonly addFn: () => void;
		readonly duplicateFn: () => void;
		readonly removeFn: () => void;
	}
}

/** Owns selection intent; collection data and synchronous mutations remain with the caller. */
export const useEditorCollectionSelectorController = ({
	count,
	itemLabelFn,
	itemMetaFn,
	itemRelatedSearchTermsFn,
	itemSearchTermsFn,
	initialSelectedIndex = 0,
	onAddFn,
	addOptions,
	onDuplicateFn,
	onRemoveFn,
	removeDisabled = false,
	focusRequest,
}: useEditorCollectionSelectorController.Props): useEditorCollectionSelectorController.Output => {
	const [selectedIndex, selectIndexFn] = useState(initialSelectedIndex);
	// Validation requests focus once; subsequent user selection still owns the edited entry.
	useLayoutEffect(() => {
		if (focusRequest !== undefined) selectIndexFn(focusRequest.index);
	}, [
		focusRequest?.index,
		focusRequest?.attempt,
	]);
	const activeIndex = count === 0 ? undefined : Math.min(selectedIndex, count - 1);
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
		onRemoveFn(activeIndex);
		selectIndexFn(Math.max(0, activeIndex - 1));
	};
	return {
		activeIndex,
		searchOptions,
		appendOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
	};
};
