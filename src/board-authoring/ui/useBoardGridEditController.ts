import { useCallback, useRef, useState, type RefObject } from "react";

import { editBoardGridCellsFn } from "~/board-authoring/fn/editBoardGridCellsFn";
import type { BoardGridCell, BoardGridPosition } from "~/board-authoring/type/BoardGridCell";
import { useBoardGridDrag } from "~/board-authoring/ui/useBoardGridDrag";

export namespace useBoardGridEditController {
	export interface Props {
		readonly cells: ReadonlyArray<BoardGridCell>;
		readonly height: number;
		readonly width: number;
		readonly onCellsChangeFn: (cells: ReadonlyArray<BoardGridCell>) => void;
	}

	export interface Output {
		readonly gridRef: RefObject<HTMLDivElement | null>;
		readonly drag: useBoardGridDrag.Output;
		readonly pickerCell: BoardGridPosition | undefined;
		readonly openPickerFn: (position: BoardGridPosition) => void;
		readonly closePickerFn: () => void;
		readonly selectItemFn: (itemUid: string) => void;
		readonly deleteCellFn: (position: BoardGridPosition) => void;
		readonly moveCellFn: (cell: BoardGridCell, offset: BoardGridPosition) => void;
	}
}

/** Coordinates authored cell edits and picker state around the existing gesture owner. */
export const useBoardGridEditController = ({
	cells,
	height,
	onCellsChangeFn,
	width,
}: useBoardGridEditController.Props): useBoardGridEditController.Output => {
	const gridRef = useRef<HTMLDivElement>(null);
	const [pickerCell, setPickerCellFn] = useState<BoardGridPosition>();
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
	const drag = useBoardGridDrag({
		cells,
		gridRef,
		height,
		onMoveFn: moveToFn,
		width,
	});
	const moveCellFn = useCallback(
		(cell: BoardGridCell, offset: BoardGridPosition) => {
			moveToFn(cell, {
				x: cell.x + offset.x,
				y: cell.y + offset.y,
			});
		},
		[
			moveToFn,
		],
	);
	const deleteCellFn = useCallback(
		(position: BoardGridPosition) => {
			applyEditFn({
				type: "remove",
				position,
			});
		},
		[
			applyEditFn,
		],
	);
	const closePickerFn = useCallback(() => setPickerCellFn(undefined), []);
	const selectItemFn = useCallback(
		(itemUid: string) => {
			if (pickerCell !== undefined)
				applyEditFn({
					type: "place",
					position: pickerCell,
					itemUid,
				});
		},
		[
			applyEditFn,
			pickerCell,
		],
	);
	return {
		gridRef,
		drag,
		pickerCell,
		openPickerFn: setPickerCellFn,
		closePickerFn,
		selectItemFn,
		deleteCellFn,
		moveCellFn,
	};
};
