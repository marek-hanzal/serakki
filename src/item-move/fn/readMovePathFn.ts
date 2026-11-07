import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { NonExhaustiveError } from "ts-pattern";

export namespace readMovePathFn {
	export interface Target {
		readonly itemId: IdSchema.Type;
		readonly position: PositionSchema.Type;
	}
	export interface Step {
		readonly position: PositionSchema.Type;
		/** Present only when the next cell is an occupied interaction endpoint. */
		readonly contactItemId?: IdSchema.Type;
	}
	export interface Props {
		readonly geometry: SpaceGeometry;
		readonly origin: PositionSchema.Type;
		/** Canonical occupants and delivery leases in this exact Space, excluding Self. */
		readonly claims: readonly PositionSchema.Type[];
		readonly goal:
			| {
					readonly type: "wander";
					/** Adjacent occupied cells with a structural Apply/Receive selector match. */
					readonly contacts: readonly Target[];
			  }
			| {
					readonly type: "nearest";
					readonly targets: readonly Target[];
			  };
	}
	/** visitedCells counts expanded free cells, excluding endpoints and the unexpanded frontier. */
	export type Result =
		| {
				readonly type: "wander";
				readonly steps: readonly Step[];
				readonly visitedCells: number;
		  }
		| {
				readonly type: "target";
				readonly step: Step;
				readonly targetItemId: IdSchema.Type;
				readonly distance: number;
				readonly visitedCells: number;
		  }
		| {
				readonly type: "blocked";
				readonly visitedCells: number;
		  };
}

const readPositionFn = (index: number, width: number): PositionSchema.Type => ({
	x: index % width,
	y: Math.floor(index / width),
});

/** One bounded search, with equal-cost diagonals and no corner cutting. Nearest ties use row order. */
export const readMovePathFn = ({
	geometry,
	origin,
	claims,
	goal,
}: readMovePathFn.Props): readMovePathFn.Result => {
	const { width } = geometry;
	const indexFn = ({ x, y }: PositionSchema.Type) => y * width + x;
	const claimed = new Set(claims.map(indexFn));
	const isInBoundsFn = (position: PositionSchema.Type) =>
		Number.isInteger(position.x) &&
		Number.isInteger(position.y) &&
		position.x >= 0 &&
		position.y >= 0 &&
		position.x < width &&
		position.y < geometry.height;
	// Search needs only blocked-cell membership; enumerating enabled cells repeats the whole Board.
	const disabled = (() => {
		switch (goal.type) {
			case "nearest": {
				const cells = new Set<number>();
				for (const position of geometry.mask)
					if (isInBoundsFn(position)) cells.add(indexFn(position));
				return cells;
			}
			case "wander": {
				return undefined;
			}
			default:
				throw new NonExhaustiveError(goal satisfies never);
		}
	})();
	const isCellFn = (position: PositionSchema.Type) =>
		disabled === undefined
			? isSpaceCellFn({
					geometry,
					position,
				})
			: isInBoundsFn(position) && !disabled.has(indexFn(position));
	const isFreeFn = (position: PositionSchema.Type) =>
		isCellFn(position) && !claimed.has(indexFn(position));
	const readNeighborsFn = (position: PositionSchema.Type) => {
		const neighbors: number[] = [];
		// Row-major adjacency also fixes which shortest first step reaches a tied endpoint.
		for (let dy = -1; dy <= 1; dy += 1)
			for (let dx = -1; dx <= 1; dx += 1) {
				if (dx === 0 && dy === 0) continue;
				const next = {
					x: position.x + dx,
					y: position.y + dy,
				};
				if (!isCellFn(next)) continue;
				if (
					// biome-ignore lint/plugin/review-long-condition: A diagonal step is legal only when both adjacent orthogonal cells are traversable. Cardinal steps need no corner check.
					dx !== 0 &&
					dy !== 0 &&
					(!isFreeFn({
						x: position.x + dx,
						y: position.y,
					}) ||
						!isFreeFn({
							x: position.x,
							y: position.y + dy,
						}))
				)
					continue;
				neighbors.push(indexFn(next));
			}
		return neighbors;
	};
	if (!isCellFn(origin))
		return {
			type: "blocked",
			visitedCells: 0,
		};
	const endpoints = new Map<number, IdSchema.Type>();
	const targets = (() => {
		switch (goal.type) {
			case "wander": {
				const { contacts } = goal;
				return contacts;
			}
			case "nearest": {
				const { targets } = goal;
				return targets;
			}
			default:
				throw new NonExhaustiveError(goal satisfies never);
		}
	})();
	for (const target of targets) {
		if (!isCellFn(target.position) || indexFn(target.position) === indexFn(origin)) continue;
		endpoints.set(indexFn(target.position), target.itemId);
	}
	if (goal.type === "wander") {
		const steps = readNeighborsFn(origin).flatMap((index): readMovePathFn.Step[] => {
			const contactItemId = endpoints.get(index);
			return claimed.has(index) && contactItemId === undefined
				? []
				: [
						{
							position: readPositionFn(index, width),
							contactItemId,
						},
					];
		});
		return {
			type: "wander",
			steps,
			visitedCells: 1,
		};
	}
	if (endpoints.size === 0)
		return {
			type: "blocked",
			visitedCells: 0,
		};
	const start = indexFn(origin);
	const queue = [
		start,
	];
	const seen = new Set([
		start,
	]);
	const firstStep = new Map<number, number>();
	let cursor = 0;
	let distance = 0;
	let visitedCells = 0;
	while (cursor < queue.length) {
		const end = queue.length;
		let selected:
			| {
					index: number;
					first: number;
					itemId: IdSchema.Type;
			  }
			| undefined;
		for (; cursor < end; cursor += 1) {
			const current = queue[cursor];
			visitedCells += 1;
			for (const next of readNeighborsFn(readPositionFn(current, width))) {
				if (seen.has(next)) continue;
				const first = firstStep.get(current) ?? next;
				const itemId = endpoints.get(next);
				if (itemId !== undefined) {
					if (selected === undefined || next < selected.index)
						selected = {
							index: next,
							first,
							itemId,
						};
					continue;
				}
				if (claimed.has(next)) continue;
				seen.add(next);
				firstStep.set(next, first);
				queue.push(next);
			}
		}
		distance += 1;
		if (selected !== undefined)
			return {
				type: "target",
				step: {
					position: readPositionFn(selected.first, width),
					contactItemId: distance === 1 ? selected.itemId : undefined,
				},
				targetItemId: selected.itemId,
				distance,
				visitedCells,
			};
	}
	return {
		type: "blocked",
		visitedCells,
	};
};
