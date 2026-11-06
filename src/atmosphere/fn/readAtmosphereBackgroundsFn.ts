import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Exact authored paths serve rendering, reference admission and guarded Material deletion. */
export const readAtmosphereBackgroundsFn = (lighting: AtmosphereLightingSchema.Type) =>
	lighting.frames.map(({ frame }, index) => ({
		background: frame.background,
		path: [
			"frames",
			index,
			"frame",
			"background",
		],
	}));
