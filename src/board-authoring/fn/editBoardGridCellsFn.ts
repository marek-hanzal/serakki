import { match } from "ts-pattern";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";

export namespace editBoardGridCellsFn {
	export type Edit =
		| {
				readonly type: "remove";
				readonly position: BoardGridPosition;
		  }
		| {
				readonly type: "place";
				readonly position: BoardGridPosition;
				readonly itemUid: string;
		  }
		| {
				readonly type: "move";
				readonly source: BoardGridCell;
				readonly target: BoardGridPosition;
				readonly width: number;
				readonly height: number;
		  };
}

/** Replaces an occupied destination when moving; other authored cells keep their identities. */
export const editBoardGridCellsFn = (
	cells: ReadonlyArray<BoardGridCell>,
	edit: editBoardGridCellsFn.Edit,
): ReadonlyArray<BoardGridCell> =>
	match(edit)
		.with(
			{
				type: "move",
			},
			({ source, target, width, height }) => {
				if (target.x < 0 || target.x >= width || target.y < 0 || target.y >= height)
					return cells;
				return [
					...cells.filter(
						({ x, y }) =>
							(x !== source.x || y !== source.y) &&
							(x !== target.x || y !== target.y),
					),
					{
						...source,
						...target,
					},
				];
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
