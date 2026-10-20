import { useState } from "react";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";

export namespace useBoardGridViewportController {
	export interface Props {
		readonly cells: readonly BoardGridCell[];
		readonly width: number;
		readonly height: number;
	}

	export interface Output {
		readonly origin: BoardGridPosition;
		readonly visibleWidth: number;
		readonly visibleHeight: number;
		readonly windowSize: number;
		readonly positions: readonly BoardGridPosition[];
		readonly cellsByPosition: ReadonlyMap<string, BoardGridCell>;
		readonly changeXFn: (value: number) => void;
		readonly changeYFn: (value: number) => void;
	}
}

const BoardGridWindowSize = 64;
const clampBoardGridOriginFn = (value: number, dimension: number) =>
	Math.min(
		Math.max(0, dimension - BoardGridWindowSize),
		Math.max(0, Number.isFinite(value) ? Math.trunc(value) : 0),
	);

/** Retains viewport intent while clamping its projection; gestures keep absolute authored coordinates. */
export const useBoardGridViewportController = ({
	cells,
	width,
	height,
}: useBoardGridViewportController.Props): useBoardGridViewportController.Output => {
	const [requestedOrigin, setRequestedOriginFn] = useState({
		x: 0,
		y: 0,
	});
	const origin = {
		x: clampBoardGridOriginFn(requestedOrigin.x, width),
		y: clampBoardGridOriginFn(requestedOrigin.y, height),
	};
	const visibleWidth = Math.max(0, Math.min(BoardGridWindowSize, width - origin.x));
	const visibleHeight = Math.max(0, Math.min(BoardGridWindowSize, height - origin.y));
	const cellsByPosition = new Map(
		cells.map((cell) => [
			`${cell.x}:${cell.y}`,
			cell,
		]),
	);
	const positions = Array.from(
		{
			length: visibleWidth * visibleHeight,
		},
		(_, index) => ({
			x: origin.x + (index % Math.max(1, visibleWidth)),
			y: origin.y + Math.floor(index / Math.max(1, visibleWidth)),
		}),
	);
	return {
		origin,
		visibleWidth,
		visibleHeight,
		windowSize: BoardGridWindowSize,
		positions,
		cellsByPosition,
		changeXFn: (value) =>
			setRequestedOriginFn({
				...origin,
				x: clampBoardGridOriginFn(value, width),
			}),
		changeYFn: (value) =>
			setRequestedOriginFn({
				...origin,
				y: clampBoardGridOriginFn(value, height),
			}),
	};
};
