import type { Light } from "~/lighting/type/Light";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightFalloffFn } from "~/lighting/fn/readLightFalloffFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace readPointLightingFn {
	export interface Contribution {
		readonly source: PointLight;
		readonly intensity: number;
	}
	export interface Result {
		readonly saturation: number;
		readonly contributions: ReadonlyArray<Contribution>;
	}
}

/** Samples direct, unoccluded light from explicit inputs. The renderer supplies visible source poses. */
export const readPointLightingFn = ({
	x,
	y,
	ambient,
	sources,
	saturation = 1,
}: {
	readonly x: number;
	readonly y: number;
	readonly ambient: Light;
	readonly sources: ReadonlyArray<PointLight>;
	readonly saturation?: number;
}): readPointLightingFn.Result => {
	const sky = readLightRadianceFn(ambient);
	let energy = sky.red * 0.2126 + sky.green * 0.7152 + sky.blue * 0.0722;
	let gradedEnergy = energy * saturation;
	const contributions: readPointLightingFn.Contribution[] = [];
	for (const source of sources) {
		const distance = Math.hypot(x - source.x, y - source.y);
		const intensity =
			source.intensity * readLightFalloffFn(distance, source.radius, source.falloff);
		if (intensity <= 0) continue;
		const light = readLightRadianceFn({
			color: source.color,
			intensity,
		});
		const weight = light.red * 0.2126 + light.green * 0.7152 + light.blue * 0.0722;
		energy += weight;
		gradedEnergy += weight * source.saturation;
		contributions.push({
			source,
			intensity,
		});
	}
	const resolvedSaturation = energy > 0 ? gradedEnergy / energy : saturation;
	return {
		saturation: resolvedSaturation,
		contributions,
	};
};
