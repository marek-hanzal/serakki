import {
	useCallback,
	useMemo,
	useRef,
	useState,
	type Dispatch,
	type SetStateAction,
	type PointerEvent,
	type MouseEvent,
	type RefObject,
} from "react";
import { editBoardGridCellsFn } from "~/board-authoring/fn/editBoardGridCellsFn";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";
import { useBoardGridDrag } from "~/board-authoring/ui/useBoardGridDrag";
import { useBoardGridPaint } from "~/board-authoring/ui/useBoardGridPaint";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";

export namespace useBoardGridEditController {
	export type Tool = "move" | "items" | "erase" | "disable" | "enable";
	export interface Props {
		readonly items: ReadonlyMap<string, ItemSchema.Type>;
		readonly cells: ReadonlyArray<BoardGridCell>;
		readonly height: number;
		readonly width: number;
		readonly mask?: SpaceMaskSchema.Type;
		readonly sourceRevision?: number;
		readonly onCellsChangeFn: Dispatch<SetStateAction<ReadonlyArray<BoardGridCell>>>;
		readonly onMaskPaintFn?: (
			positions: readonly BoardGridPosition[],
			enabled: boolean,
		) => void;
	}
	export interface Output {
		readonly gridRef: RefObject<HTMLDivElement | null>;
		readonly dragVisual: useBoardGridDrag.Output["dragVisual"];
		readonly tool: Tool;
		readonly itemUid: string | undefined;
		readonly setToolFn: (tool: Tool) => void;
		readonly selectItemFn: (itemUid: string) => void;
		readonly contextCellFn: (
			event: MouseEvent<HTMLButtonElement>,
			cell: BoardGridCell | undefined,
		) => void;
		readonly pointerDownCellFn: (
			event: PointerEvent<HTMLButtonElement>,
			position: BoardGridPosition,
			cell: BoardGridCell | undefined,
		) => void;
	}
}

/** Coordinates explicit authored brushes; accepted changes stay in the existing parent draft. */
export const useBoardGridEditController = ({
	cells,
	items,
	height,
	mask: inputMask,
	onCellsChangeFn,
	onMaskPaintFn,
	sourceRevision,
	width,
}: useBoardGridEditController.Props): useBoardGridEditController.Output => {
	const mask = useMemo(
		() => inputMask ?? [],
		[
			inputMask,
		],
	);
	const gridRef = useRef<HTMLDivElement>(null);
	const [tool, setToolFn] = useState<useBoardGridEditController.Tool>("move");
	const [itemUid, setItemUidFn] = useState<string>();
	const geometry = {
		width,
		height,
		mask,
	};
	const moveToFn = useCallback(
		(source: BoardGridCell, target: BoardGridPosition) => {
			onCellsChangeFn((current) =>
				editBoardGridCellsFn(current, {
					type: "move",
					source,
					target,
					geometry: {
						width,
						height,
						mask,
					},
				}),
			);
		},
		[
			width,
			height,
			mask,
			onCellsChangeFn,
		],
	);
	const { dragVisual, startDragFn } = useBoardGridDrag({
		cells,
		gridRef,
		height,
		onMoveFn: moveToFn,
		width,
		enabled: tool === "move",
		mask,
		sourceRevision,
	});
	const { startPaintFn } = useBoardGridPaint({
		enabled:
			tool !== "move" && (tool !== "items" || (itemUid !== undefined && items.has(itemUid))),
		gridRef,
		width,
		height,
		tool,
		itemUid,
		sourceRevision,
		paintFn: (positions) => {
			if (tool === "enable" || tool === "disable") {
				onMaskPaintFn?.(positions, tool === "enable");
				return;
			}
			onCellsChangeFn((current) => {
				let next = current;
				for (const position of positions) {
					if (tool === "erase")
						next = editBoardGridCellsFn(next, {
							type: "remove",
							position,
						});
					else if (
						tool === "items" &&
						itemUid !== undefined &&
						items.has(itemUid) &&
						isSpaceCellFn({
							geometry,
							position,
						})
					)
						next = editBoardGridCellsFn(next, {
							type: "place",
							position,
							itemUid,
						});
				}
				return next;
			});
		},
	});
	const selectItemFn = (uid: string) => {
		setItemUidFn(uid);
		setToolFn("items");
	};
	const contextCellFn = useCallback(
		(event: MouseEvent<HTMLButtonElement>, cell: BoardGridCell | undefined) => {
			event.preventDefault();
			if (cell === undefined || (tool !== "move" && tool !== "items")) return;
			onCellsChangeFn((current) =>
				editBoardGridCellsFn(current, {
					type: "remove",
					position: cell,
				}),
			);
		},
		[
			onCellsChangeFn,
			tool,
		],
	);
	const dragCellFn = useCallback<useBoardGridEditController.Output["pointerDownCellFn"]>(
		(event, _position, cell) => {
			if (cell !== undefined) startDragFn(event, cell);
		},
		[
			startDragFn,
		],
	);
	const paintCellFn: useBoardGridEditController.Output["pointerDownCellFn"] = (event, position) =>
		startPaintFn(event, position);
	return {
		gridRef,
		dragVisual,
		tool,
		itemUid,
		setToolFn,
		selectItemFn,
		contextCellFn,
		pointerDownCellFn: tool === "move" ? dragCellFn : paintCellFn,
	};
};
