import { readLightColorFn } from "~/lighting/fn/readLightColorFn";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import type { Light } from "~/lighting/type/Light";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightFalloffFn } from "~/lighting/fn/readLightFalloffFn";

export namespace readPointLightingFn {
	export interface Contribution {
		readonly source: PointLight;
		readonly distance: number;
		readonly intensity: number;
	}
	export interface Result {
		readonly color: number;
		readonly radiance: LightRadiance;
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
}: {
	readonly x: number;
	readonly y: number;
	readonly ambient: Light;
	readonly sources: ReadonlyArray<PointLight>;
	readonly maxBrightness: number;
}): readPointLightingFn.Result => {
	let red = 0;
	let green = 0;
	let blue = 0;
	const contributions: readPointLightingFn.Contribution[] = [];
	for (const source of sources) {
		const distance = Math.hypot(x - source.x, y - source.y);
		const intensity = source.intensity * readLightFalloffFn(distance, source.radius);
		if (intensity <= 0) continue;
		red += (((source.color >> 16) & 255) / 255) * intensity;
		green += (((source.color >> 8) & 255) / 255) * intensity;
		blue += ((source.color & 255) / 255) * intensity;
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
	return {
		color: readLightColorFn({
			ambient,
			unshadowed: radiance,
			maxBrightness,
		}),
		radiance,
		contributions,
	};
};
