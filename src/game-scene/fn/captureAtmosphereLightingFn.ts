import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";

// A separate activation retains only values; builder callbacks cannot keep the previous sampler alive.
const readCaptureFn = (
	grid: readonly AtmosphereLighting[],
	exact: ReadonlyMap<string, AtmosphereLighting>,
) => {
	const size = 33;
	return (x: number, y: number): AtmosphereLighting => {
		const cached = exact.get(`${x}:${y}`);
		if (cached !== undefined) return cached;
		const column = Math.max(0, Math.min(size - 1, x * (size - 1)));
		const row = Math.max(0, Math.min(size - 1, y * (size - 1)));
		const left = Math.min(size - 2, Math.floor(column));
		const top = Math.min(size - 2, Math.floor(row));
		const dx = column - left,
			dy = row - top;
		return blendAtmosphereLightingFn([
			{
				lighting: grid[top * size + left]!,
				weight: (1 - dx) * (1 - dy),
			},
			{
				lighting: grid[top * size + left + 1]!,
				weight: dx * (1 - dy),
			},
			{
				lighting: grid[(top + 1) * size + left]!,
				weight: (1 - dx) * dy,
			},
			{
				lighting: grid[(top + 1) * size + left + 1]!,
				weight: dx * dy,
			},
		]);
	};
};

/** Copies values, never a previous sampler: repeated retargets retain one grid and current face points. */
export const captureAtmosphereLightingFn = (
	sampleFn: (x: number, y: number) => AtmosphereLighting,
	points: readonly {
		readonly x: number;
		readonly y: number;
	}[],
) => {
	const readFn = (x: number, y: number) => ({
		...sampleFn(x, y),
		bodies: [],
	});
	const size = 33;
	const grid = Array.from(
		{
			length: size * size,
		},
		(_, index) => readFn((index % size) / (size - 1), Math.floor(index / size) / (size - 1)),
	);
	const exact = new Map(
		points.map(({ x, y }) => [
			`${x}:${y}`,
			readFn(x, y),
		]),
	);
	return readCaptureFn(grid, exact);
};
