import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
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
		readonly geometry: SpaceGeometry.Prepared;
		readonly origin: PositionSchema.Type;
		/** Canonical occupants in this exact Space, excluding Self. */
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
	export type Result =
		| {
				readonly type: "wander";
				readonly steps: readonly Step[];
		  }
		| {
				readonly type: "target";
				readonly step: Step;
		  }
		| {
				readonly type: "blocked";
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
	const { playable, offsets, edges } = geometry.topology;
	const isInBoundsFn = (position: PositionSchema.Type) =>
		Number.isInteger(position.x) &&
		Number.isInteger(position.y) &&
		position.x >= 0 &&
		position.y >= 0 &&
		position.x < width &&
		position.y < geometry.height;
	const isCellFn = (position: PositionSchema.Type) =>
		isInBoundsFn(position) && playable[indexFn(position)];
	const isEdgeOpenFn = (firstCorner: number, secondCorner: number) =>
		firstCorner === 65535 || (!claimed.has(firstCorner) && !claimed.has(secondCorner));
	if (!isCellFn(origin))
		return {
			type: "blocked",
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
		const steps: readMovePathFn.Step[] = [];
		const start = indexFn(origin);
		for (let edgeIndex = offsets[start]; edgeIndex < offsets[start + 1]; edgeIndex += 1) {
			const base = edgeIndex * 3;
			const index = edges[base];
			const firstCorner = edges[base + 1];
			const secondCorner = edges[base + 2];
			if (!isEdgeOpenFn(firstCorner, secondCorner)) continue;
			const contactItemId = endpoints.get(index);
			if (claimed.has(index) && contactItemId === undefined) continue;
			steps.push({
				position: readPositionFn(index, width),
				contactItemId,
			});
		}
		return {
			type: "wander",
			steps,
		};
	}
	if (endpoints.size === 0)
		return {
			type: "blocked",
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
	while (cursor < queue.length) {
		const end = queue.length;
		let selected:
			| {
					index: number;
					first: number;
					contactItemId: IdSchema.Type | undefined;
			  }
			| undefined;
		for (; cursor < end; cursor += 1) {
			const current = queue[cursor];
			for (
				let edgeIndex = offsets[current];
				edgeIndex < offsets[current + 1];
				edgeIndex += 1
			) {
				const base = edgeIndex * 3;
				const next = edges[base];
				const firstCorner = edges[base + 1];
				const secondCorner = edges[base + 2];
				if (!isEdgeOpenFn(firstCorner, secondCorner)) continue;
				if (seen.has(next)) continue;
				const first = firstStep.get(current) ?? next;
				const itemId = endpoints.get(next);
				if (itemId !== undefined) {
					if (selected === undefined || next < selected.index)
						selected = {
							index: next,
							first,
							contactItemId: current === start ? itemId : undefined,
						};
					continue;
				}
				if (claimed.has(next)) continue;
				seen.add(next);
				firstStep.set(next, first);
				queue.push(next);
			}
		}
		if (selected !== undefined)
			return {
				type: "target",
				step: {
					position: readPositionFn(selected.first, width),
					contactItemId: selected.contactItemId,
				},
			};
	}
	return {
		type: "blocked",
	};
};
