import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { boardCellSize } from "~/game-scene/constant/boardCellSize";

interface ReadMainLayoutProps {
	readonly boardHeight: number;
	readonly boardWidth: number;
}

/** Computes fixed world-cell geometry for the camera-controlled Board. */
export const readMainLayoutFn = ({
	boardHeight,
	boardWidth,
}: ReadMainLayoutProps): SurfaceLayout => {
	return {
		cellSize: boardCellSize,
		columns: boardWidth,
		height: boardHeight * boardCellSize,
		kind: "board",
		rows: boardHeight,
		width: boardWidth * boardCellSize,
		x: 0,
		y: 0,
	};
};
