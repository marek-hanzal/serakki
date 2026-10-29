import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";
import type { AtmosphereLightVariationSchema } from "~/atmosphere/schema/AtmosphereLightVariationSchema";

export namespace AtmosphereLighting {
	/** X/Y use the corresponding Board axis; width uses its larger dimension; angle is in radians. */
	export interface Band {
		readonly x: number;
		readonly y: number;
		readonly angle: number;
		readonly width: number;
		readonly softness: number;
		readonly color: number;
		readonly alpha: number;
	}
}

/** Resolved presentation values; no Pixi resources, elapsed time or gameplay state. */
export interface AtmosphereLighting {
	readonly board:
		| {
				readonly a: number;
				readonly b: number;
		  }
		| undefined;
	readonly ambient: {
		readonly color: number;
		readonly alpha: number;
	};
	readonly sun: AtmosphereLighting.Band;
	readonly moon: AtmosphereLighting.Band;
	readonly twilight: AtmosphereLighting.Band;
	readonly variation:
		| {
				readonly settings: AtmosphereLightVariationSchema.Type;
				readonly phase: number;
		  }
		| undefined;
	readonly shadows: ArtworkShadowLighting;
}
