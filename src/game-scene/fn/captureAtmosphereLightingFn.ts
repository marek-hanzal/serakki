import type { CelestialLight } from "~/lighting/type/CelestialLight";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";

export namespace captureAtmosphereLightingFn {
	export interface Sample {
		readonly lighting: AtmosphereLighting;
		readonly celestialLight: CelestialLight;
	}
}

// A separate activation retains only values; builder callbacks cannot keep the previous sampler alive.
const readCaptureFn = (
	grid: readonly captureAtmosphereLightingFn.Sample[],
	exact: ReadonlyMap<string, captureAtmosphereLightingFn.Sample>,
) => {
	const size = 33;
	return (x: number, y: number): captureAtmosphereLightingFn.Sample => {
		const cached = exact.get(`${x}:${y}`);
		if (cached !== undefined) return cached;
		const column = Math.max(0, Math.min(size - 1, x * (size - 1)));
		const row = Math.max(0, Math.min(size - 1, y * (size - 1)));
		const left = Math.min(size - 2, Math.floor(column));
		const top = Math.min(size - 2, Math.floor(row));
		const dx = column - left,
			dy = row - top;
		const samples = [
			{
				sample: grid[top * size + left]!,
				weight: (1 - dx) * (1 - dy),
			},
			{
				sample: grid[top * size + left + 1]!,
				weight: dx * (1 - dy),
			},
			{
				sample: grid[(top + 1) * size + left]!,
				weight: (1 - dx) * dy,
			},
			{
				sample: grid[(top + 1) * size + left + 1]!,
				weight: dx * dy,
			},
		];
		return {
			lighting: blendAtmosphereLightingFn(
				samples.map(({ sample, weight }) => ({
					lighting: sample.lighting,
					weight,
				})),
			),
			get celestialLight(): CelestialLight {
				const channelFn = (channel: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) =>
					samples.reduce(
						(sum, { sample, weight }) => sum + sample.celestialLight[channel] * weight,
						0,
					);
				return [
					channelFn(0),
					channelFn(1),
					channelFn(2),
					channelFn(3),
					channelFn(4),
					channelFn(5),
					channelFn(6),
					channelFn(7),
				];
			},
		};
	};
};

/** Copies values, never a previous sampler: repeated retargets retain one grid and current face points. */
export const captureAtmosphereLightingFn = (
	sampleFn: (x: number, y: number) => captureAtmosphereLightingFn.Sample,
	points: readonly {
		readonly x: number;
		readonly y: number;
	}[],
) => {
	const readFn = (x: number, y: number) => {
		const { lighting, celestialLight } = sampleFn(x, y);
		return {
			lighting: {
				...lighting,
				bodies: [],
			},
			celestialLight,
		};
	};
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
