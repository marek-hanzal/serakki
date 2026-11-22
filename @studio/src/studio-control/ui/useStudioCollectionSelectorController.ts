// long-file: 298 lines; one selection intent: row keys, the selected index and admitted insert, move and remove keep rendered rows and selection in step.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";

export namespace useStudioCollectionSelectorController {
	export interface FocusRequest {
		readonly index: number;
		readonly attempt: number;
	}

	export interface Props {
		readonly count: number;
		readonly itemLabelFn: (index: number) => string;
		readonly itemMetaFn?: (index: number) => string | undefined;
		readonly itemRelatedSearchTermsFn?: (index: number) => ReadonlyArray<string | number>;
		readonly itemSearchTermsFn?: (index: number) => ReadonlyArray<string | number>;
		readonly initialSelectedIndex?: number;
		readonly selectedIndex?: number;
		readonly onAddFn?: () => void | boolean | Promise<boolean>;
		readonly addOptions?: readonly StudioAddChoiceOption[];
		readonly onDuplicateFn?: (activeIndex: number) => void | boolean | Promise<boolean>;
		readonly onRemoveFn?: (activeIndex: number) => void;
		/** The caller may also remove an explicitly configured empty collection. */
		readonly onRemoveEmptyFn?: () => void;
		readonly onMoveFn?: (from: number, to: number) => void;
		readonly onSelectedIndexChangeFn?: (index: number) => void;
		readonly removeDisabledFn?: (index: number) => boolean;
		readonly focusRequest?: FocusRequest;
	}

	export interface Output {
		readonly activeIndex: number | undefined;
		readonly selectionKey: number;
		readonly rowKeys: readonly number[];
		readonly moveFn: (direction: -1 | 1) => void;
		readonly moveIndexFn: (from: number, to: number) => void;
		readonly duplicateIndexFn: (index: number) => boolean | Promise<boolean>;
		readonly removeIndexFn: (index: number) => void;
		readonly navigationRef: RefObject<HTMLElement | null>;
		readonly searchOptions: readonly StudioSearchOption[];
		readonly appendOptions: readonly StudioAddChoiceOption[] | undefined;
		readonly selectIndexFn: (index: number) => void;
		readonly addFn: () => boolean | Promise<boolean>;
		readonly duplicateFn: () => boolean | Promise<boolean>;
		readonly removeFn: () => void;
		readonly removeAvailable: boolean;
	}
}

/** Owns selection intent; the caller admits mutations before their new row becomes selected. */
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
	onRemoveEmptyFn,
	onMoveFn,
	onSelectedIndexChangeFn,
	removeDisabledFn,
	focusRequest,
}: useStudioCollectionSelectorController.Props): useStudioCollectionSelectorController.Output => {
	const [selection, setSelectionFn] = useState({
		index: selectedIndex ?? initialSelectedIndex,
		key: 0,
	});
	// These keys identify rendered rows across indexed edits, never authored objects.
	const [rows, setRowsFn] = useState(() => ({
		keys: Array.from(
			{
				length: count,
			},
			(_, index) => index,
		),
		nextKey: count,
	}));
	if (rows.keys.length !== count) {
		const added = Math.max(0, count - rows.keys.length);
		setRowsFn({
			keys: [
				...rows.keys.slice(0, count),
				...Array.from(
					{
						length: added,
					},
					(_, index) => rows.nextKey + index,
				),
			],
			nextKey: rows.nextKey + added,
		});
	}
	const appendRowFn = (index: number) => {
		setRowsFn((current) => {
			// A synchronous external store may already have padded the appended row.
			const keys = current.keys.slice(0, count);
			return {
				keys: [
					...keys.slice(0, index),
					current.nextKey,
					...keys.slice(index),
				],
				nextKey: current.nextKey + 1,
			};
		});
	};
	const lastFocusAttempt = useRef<number | undefined>(undefined);
	const controlled = selectedIndex !== undefined;
	const navigationRef = useRef<HTMLElement | null>(null);
	const selectIndexFn = (index: number) => {
		setSelectionFn((current) => ({
			index,
			key: current.key + (index === current.index ? 0 : 1),
		}));
		onSelectedIndexChangeFn?.(index);
	};
	// Validation requests focus once; subsequent user selection still owns the edited entry.
	useLayoutEffect(() => {
		if (
			controlled ||
			focusRequest === undefined ||
			lastFocusAttempt.current === focusRequest.attempt
		)
			return;
		lastFocusAttempt.current = focusRequest.attempt;
		setSelectionFn((current) => ({
			index: focusRequest.index,
			key: current.key + (current.index === focusRequest.index ? 0 : 1),
		}));
	}, [
		controlled,
		focusRequest?.index,
		focusRequest?.attempt,
	]);
	const activeIndex =
		count === 0
			? undefined
			: Math.max(0, Math.min(selectedIndex ?? selection.index, count - 1));
	// A move keeps the edit visit mounted; other selection changes retire its nested editors.
	if (selection.index !== (activeIndex ?? 0))
		setSelectionFn({
			index: activeIndex ?? 0,
			key: selection.key + 1,
		});
	const moveIndexFn = (from: number, to: number) => {
		if (onMoveFn === undefined || activeIndex === undefined || to < 0 || to >= count) return;
		setRowsFn((current) => ({
			...current,
			keys: editStudioCollectionFn(current.keys, {
				type: "move",
				from,
				to,
			}),
		}));
		onMoveFn(from, to);
		let next = activeIndex;
		if (activeIndex === from) next = to;
		else if (from < activeIndex && to >= activeIndex) next = activeIndex - 1;
		else if (from > activeIndex && to <= activeIndex) next = activeIndex + 1;
		setSelectionFn((current) => ({
			index: next,
			key: current.key,
		}));
		onSelectedIndexChangeFn?.(next);
	};
	const moveFn = (direction: -1 | 1) => {
		if (activeIndex !== undefined) moveIndexFn(activeIndex, activeIndex + direction);
	};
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
	const insertFn = (
		index: number,
		result: void | boolean | Promise<boolean>,
		duplicate = false,
	) => {
		const acceptFn = (accepted: boolean | void) => {
			if (accepted === false) return false;
			appendRowFn(index);
			if (duplicate) {
				setSelectionFn((current) => ({
					index,
					key: current.key + 1,
				}));
				onSelectedIndexChangeFn?.(index);
			} else selectIndexFn(index);
			return true;
		};
		return result instanceof Promise ? result.then(acceptFn) : acceptFn(result);
	};
	const appendOptionFn = (option: StudioAddChoiceOption): StudioAddChoiceOption => ({
		...option,
		onSelectFn: () => insertFn(count, option.onSelectFn()),
	});
	const appendOptions = addOptions?.map(appendOptionFn);
	const addFn = () => {
		if (onAddFn === undefined) return false;
		return insertFn(count, onAddFn());
	};
	const duplicateIndexFn = (index: number) => {
		if (onDuplicateFn === undefined) return false;
		return insertFn(index + 1, onDuplicateFn(index), true);
	};
	const duplicateFn = () => {
		return activeIndex === undefined ? false : duplicateIndexFn(activeIndex);
	};
	const removeIndexFn = (index: number) => {
		if (onRemoveFn === undefined || activeIndex === undefined || removeDisabledFn?.(index))
			return;
		setRowsFn((current) => ({
			...current,
			keys: editStudioCollectionFn(current.keys, {
				type: "remove",
				index,
			}),
		}));
		onRemoveFn(index);
		const next = index <= activeIndex ? Math.max(0, activeIndex - 1) : activeIndex;
		setSelectionFn((current) => ({
			index: next,
			key: current.key + (index === activeIndex ? 1 : 0),
		}));
		onSelectedIndexChangeFn?.(next);
	};
	const removeAvailable =
		activeIndex === undefined
			? onRemoveEmptyFn !== undefined
			: onRemoveFn !== undefined && removeDisabledFn?.(activeIndex) !== true;
	const removeFn = () => {
		if (!removeAvailable) return;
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
		if (activeIndex === undefined) {
			onRemoveEmptyFn?.();
			return;
		}
		removeIndexFn(activeIndex);
	};
	return {
		activeIndex,
		selectionKey: selection.key,
		rowKeys: rows.keys,
		moveFn,
		moveIndexFn,
		duplicateIndexFn,
		removeIndexFn,
		navigationRef,
		searchOptions,
		appendOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
		removeAvailable,
	};
};
