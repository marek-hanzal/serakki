import { useAtomRef } from "@effect/atom-react";
import {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent,
	type RefObject,
} from "react";
import { match } from "ts-pattern";
import { editBoardGridCellsFn } from "~/board-authoring/fn/editBoardGridCellsFn";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";
import { useBoardGridDrag } from "~/board-authoring/ui/useBoardGridDrag";
import * as AtomRef from "effect/reactivity/AtomRef";

interface PickerRequest {
	readonly position: BoardGridPosition;
}

export namespace useBoardGridEditController {
	export interface Props {
		readonly cells: ReadonlyArray<BoardGridCell>;
		readonly height: number;
		readonly width: number;
		readonly onCellsChangeFn: (cells: ReadonlyArray<BoardGridCell>) => void;
	}

	export interface Output {
		readonly gridRef: RefObject<HTMLDivElement | null>;
		readonly dragVisual: useBoardGridDrag.Output["dragVisual"];
		readonly pickerCell: BoardGridPosition | undefined;
		readonly closePickerFn: () => void;
		readonly selectItemFn: (itemUid: string) => void;
		readonly clickCellFn: (
			event: MouseEvent<HTMLButtonElement>,
			position: BoardGridPosition,
		) => void;
		readonly contextCellFn: (
			event: MouseEvent<HTMLButtonElement>,
			cell: BoardGridCell | undefined,
		) => void;
		readonly keyDownCellFn: (
			event: KeyboardEvent<HTMLButtonElement>,
			cell: BoardGridCell | undefined,
		) => void;
		readonly pointerDownCellFn: (
			event: PointerEvent<HTMLButtonElement>,
			cell: BoardGridCell | undefined,
		) => void;
	}
}

/** Coordinates snapshot-bound placement requests and gestures without copying authored cells. */
export const useBoardGridEditController = ({
	cells,
	height,
	onCellsChangeFn,
	width,
}: useBoardGridEditController.Props): useBoardGridEditController.Output => {
	const gridRef = useRef<HTMLDivElement>(null);
	const pickerOwner = useMemo(
		() => ({
			active: false,
			request: AtomRef.make<PickerRequest | undefined>(undefined),
		}),
		[
			cells,
			width,
			height,
		],
	);
	const picker = useAtomRef(pickerOwner.request);
	useLayoutEffect(() => {
		pickerOwner.active = true;
		return () => {
			pickerOwner.active = false;
			pickerOwner.request.set(undefined);
		};
	}, [
		pickerOwner,
	]);
	const applyEditFn = useCallback(
		(edit: editBoardGridCellsFn.Edit) => {
			const next = editBoardGridCellsFn(cells, edit);
			if (next !== cells) onCellsChangeFn(next);
		},
		[
			cells,
			onCellsChangeFn,
		],
	);
	const moveToFn = useCallback(
		(source: BoardGridCell, target: BoardGridPosition) => {
			applyEditFn({
				type: "move",
				source,
				target,
				width,
				height,
			});
		},
		[
			applyEditFn,
			width,
			height,
		],
	);
	const { dragVisual, startDragFn, suppressClickRef } = useBoardGridDrag({
		cells,
		gridRef,
		height,
		onMoveFn: moveToFn,
		width,
	});
	const closePickerFn = useCallback(() => {
		if (pickerOwner.active && pickerOwner.request.value === picker)
			pickerOwner.request.set(undefined);
	}, [
		pickerOwner,
		picker,
	]);
	const selectItemFn = useCallback(
		(itemUid: string) => {
			if (!pickerOwner.active || picker === undefined || pickerOwner.request.value !== picker)
				return;
			// A choice consumes its exact request before notifying the draft owner.
			pickerOwner.request.set(undefined);
			applyEditFn({
				type: "place",
				position: picker.position,
				itemUid,
			});
		},
		[
			applyEditFn,
			pickerOwner,
			picker,
		],
	);
	const clickCellFn = useCallback(
		(event: MouseEvent<HTMLButtonElement>, position: BoardGridPosition) => {
			if (suppressClickRef.current || event.altKey || event.metaKey) return;
			if (!pickerOwner.active || pickerOwner.request.value !== undefined) return;
			pickerOwner.request.set({
				position,
			});
		},
		[
			pickerOwner,
			suppressClickRef,
		],
	);
	const contextCellFn = useCallback(
		(event: MouseEvent<HTMLButtonElement>, cell: BoardGridCell | undefined) => {
			event.preventDefault();
			if (cell !== undefined)
				applyEditFn({
					type: "remove",
					position: cell,
				});
		},
		[
			applyEditFn,
		],
	);
	const keyDownCellFn = useCallback(
		(event: KeyboardEvent<HTMLButtonElement>, cell: BoardGridCell | undefined) => {
			if (cell === undefined) return;
			if (event.key === "Delete" || event.key === "Backspace") {
				event.preventDefault();
				applyEditFn({
					type: "remove",
					position: cell,
				});
				return;
			}
			if (!event.altKey && !event.metaKey) return;
			const offset = match(event.key)
				.with("ArrowLeft", () => ({
					x: -1,
					y: 0,
				}))
				.with("ArrowRight", () => ({
					x: 1,
					y: 0,
				}))
				.with("ArrowUp", () => ({
					x: 0,
					y: -1,
				}))
				.with("ArrowDown", () => ({
					x: 0,
					y: 1,
				}))
				.otherwise(() => undefined);
			if (offset === undefined) return;
			event.preventDefault();
			moveToFn(cell, {
				x: cell.x + offset.x,
				y: cell.y + offset.y,
			});
		},
		[
			applyEditFn,
			moveToFn,
		],
	);
	const pointerDownCellFn = useCallback(
		(event: PointerEvent<HTMLButtonElement>, cell: BoardGridCell | undefined) => {
			if (cell !== undefined) startDragFn(event, cell);
		},
		[
			startDragFn,
		],
	);
	return {
		gridRef,
		dragVisual,
		pickerCell: picker?.position,
		closePickerFn,
		selectItemFn,
		clickCellFn,
		contextCellFn,
		keyDownCellFn,
		pointerDownCellFn,
	};
};
