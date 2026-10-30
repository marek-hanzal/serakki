import { readLightColorFn } from "~/lighting/fn/readLightColorFn";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import type { Light } from "~/lighting/type/Light";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightFalloffFn } from "~/lighting/fn/readLightFalloffFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace readPointLightingFn {
	export interface Contribution {
		readonly source: PointLight;
		readonly distance: number;
		readonly intensity: number;
	}
	export interface Result {
		readonly color: number;
		readonly radiance: LightRadiance;
		readonly saturation: number;
		readonly contributions: ReadonlyArray<Contribution>;
	}
}

/** Samples direct, unoccluded light from explicit inputs. Canonical queries supply canonical sources; presentation supplies visible poses. */
export const readPointLightingFn = ({
	x,
	y,
	ambient,
	sources,
	maxBrightness,
	saturation = 1,
}: {
	readonly x: number;
	readonly y: number;
	readonly ambient: Light;
	readonly sources: ReadonlyArray<PointLight>;
	readonly maxBrightness: number;
	readonly saturation?: number;
}): readPointLightingFn.Result => {
	let red = 0;
	let green = 0;
	let blue = 0;
	const sky = readLightRadianceFn(ambient);
	let energy = sky.red * 0.2126 + sky.green * 0.7152 + sky.blue * 0.0722;
	let gradedEnergy = energy * saturation;
	const contributions: readPointLightingFn.Contribution[] = [];
	for (const source of sources) {
		const distance = Math.hypot(x - source.x, y - source.y);
		const intensity = source.intensity * readLightFalloffFn(distance, source.radius);
		if (intensity <= 0) continue;
		const light = readLightRadianceFn({
			color: source.color,
			intensity,
		});
		red += light.red;
		green += light.green;
		blue += light.blue;
		const weight = light.red * 0.2126 + light.green * 0.7152 + light.blue * 0.0722;
		energy += weight;
		gradedEnergy += weight * source.saturation;
		contributions.push({
			source,
			distance,
			intensity,
		});
	}
	const radiance = {
		red,
		green,
		blue,
	};
	const resolvedSaturation = energy > 0 ? gradedEnergy / energy : saturation;
	return {
		color: readLightColorFn({
			ambient,
			unshadowed: radiance,
			maxBrightness,
			saturation: resolvedSaturation,
		}),
		radiance,
		saturation: resolvedSaturation,
		contributions,
	};
};
