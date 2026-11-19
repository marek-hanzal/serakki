import { match } from "ts-pattern";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~studio/board-authoring/type/BoardGridPosition";

export namespace editBoardGridCellsFn {
	export type Edit =
		| {
				readonly type: "remove";
				readonly position: BoardGridPosition;
		  }
		| {
				readonly type: "place";
				readonly position: BoardGridPosition;
				readonly itemUid: number;
		  }
		| {
				readonly type: "move";
				readonly source: BoardGridCell;
				readonly target: BoardGridPosition;
				readonly geometry: SpaceGeometry;
		  };
}

/** Authored movement swaps placements; it never executes gameplay or silently discards another Item. */
export const editBoardGridCellsFn = (
	cells: ReadonlyArray<BoardGridCell>,
	edit: editBoardGridCellsFn.Edit,
): ReadonlyArray<BoardGridCell> =>
	match(edit)
		.with(
			{
				type: "move",
			},
			({ source, target, geometry }) => {
				if (
					!isSpaceCellFn({
						geometry,
						position: target,
					})
				)
					return cells;
				if (source.x === target.x && source.y === target.y) return cells;
				const occupied = cells.find(({ x, y }) => x === target.x && y === target.y);
				if (
					occupied !== undefined &&
					!isSpaceCellFn({
						geometry,
						position: source,
					})
				)
					return cells;
				return cells.map((cell) => {
					if (cell.x === source.x && cell.y === source.y)
						return {
							...cell,
							...target,
						};
					if (cell === occupied)
						return {
							...cell,
							x: source.x,
							y: source.y,
						};
					return cell;
				});
			},
		)
		.with(
			{
				type: "remove",
			},
			({ position }) => {
				const index = cells.findIndex(({ x, y }) => x === position.x && y === position.y);
				return index === -1
					? cells
					: cells.filter((_, candidateIndex) => candidateIndex !== index);
			},
		)
		.with(
			{
				type: "place",
			},
			({ position, itemUid }) => {
				const index = cells.findIndex(({ x, y }) => x === position.x && y === position.y);
				const next = {
					itemUid,
					...position,
				};
				return index === -1
					? [
							...cells,
							next,
						]
					: cells.map((cell, candidateIndex) => (candidateIndex === index ? next : cell));
			},
		)
		.exhaustive();
