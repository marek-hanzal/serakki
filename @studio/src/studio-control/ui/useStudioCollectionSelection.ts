import { useLayoutEffect, useRef, useState } from "react";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";

export namespace useStudioCollectionSelection {
	/** A failed Save's first collection issue; each attempt selects its row once. */
	export interface FocusRequest {
		readonly index: number;
		readonly attempt: number;
	}

	export interface Props {
		readonly count: number;
		readonly initialSelectedIndex?: number;
		/** Deep-link selection; the caller follows `onSelectedIndexChangeFn` to keep it current. */
		readonly selectedIndex?: number;
		readonly onSelectedIndexChangeFn?: (index: number) => void;
		readonly focusRequest?: FocusRequest;
	}

	export interface Output {
		readonly activeIndex: number | undefined;
		/** Changes whenever the selected entry changes; a move keeps it so the edit visit stays mounted. */
		readonly selectionKey: number;
		/** Rendered-row identities across indexed edits, never authored objects. */
		readonly rowKeys: readonly number[];
		readonly selectFn: (index: number) => void;
		/** Records an admitted insert at `index` and selects it; a duplicate always starts a new visit. */
		readonly insertedFn: (index: number, duplicate: boolean) => void;
		/** Moves an existing row; `commitFn` edits the caller's collection between the key and selection updates. */
		readonly moveFn: (from: number, to: number, commitFn: () => void) => void;
		/** Removes an existing row; `commitFn` edits the caller's collection between the key and selection updates. */
		readonly removeFn: (index: number, commitFn: () => void) => void;
	}
}

/** Keeps row identities and the selected row in step with admitted inserts, moves and removals. */
export const useStudioCollectionSelection = ({
	count,
	initialSelectedIndex = 0,
	selectedIndex,
	onSelectedIndexChangeFn,
	focusRequest,
}: useStudioCollectionSelection.Props): useStudioCollectionSelection.Output => {
	const [selection, setSelectionFn] = useState({
		index: selectedIndex ?? initialSelectedIndex,
		key: 0,
	});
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
	const lastFocusAttempt = useRef<number | undefined>(undefined);
	const controlled = selectedIndex !== undefined;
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
	const selectFn = (index: number) => {
		setSelectionFn((current) => ({
			index,
			key: current.key + (index === current.index ? 0 : 1),
		}));
		onSelectedIndexChangeFn?.(index);
	};
	return {
		activeIndex,
		selectionKey: selection.key,
		rowKeys: rows.keys,
		selectFn,
		insertedFn: (index, duplicate) => {
			setRowsFn((current) => {
				// A synchronous external store may already have padded the inserted row.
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
			if (!duplicate) return selectFn(index);
			setSelectionFn((current) => ({
				index,
				key: current.key + 1,
			}));
			onSelectedIndexChangeFn?.(index);
		},
		moveFn: (from, to, commitFn) => {
			if (activeIndex === undefined) return;
			setRowsFn((current) => ({
				...current,
				keys: editStudioCollectionFn(current.keys, {
					type: "move",
					from,
					to,
				}),
			}));
			commitFn();
			let next = activeIndex;
			if (activeIndex === from) next = to;
			else if (from < activeIndex && to >= activeIndex) next = activeIndex - 1;
			else if (from > activeIndex && to <= activeIndex) next = activeIndex + 1;
			setSelectionFn((current) => ({
				index: next,
				key: current.key,
			}));
			onSelectedIndexChangeFn?.(next);
		},
		removeFn: (index, commitFn) => {
			if (activeIndex === undefined) return;
			setRowsFn((current) => ({
				...current,
				keys: editStudioCollectionFn(current.keys, {
					type: "remove",
					index,
				}),
			}));
			commitFn();
			const next = index <= activeIndex ? Math.max(0, activeIndex - 1) : activeIndex;
			setSelectionFn((current) => ({
				index: next,
				key: current.key + (index === activeIndex ? 1 : 0),
			}));
			onSelectedIndexChangeFn?.(next);
		},
	};
};
