import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Explicit creation preset; persisted definitions always carry the complete chosen settings. */
export const DefaultAtmosphereLighting = {
	type: "cycle",
	variation: {
		seed: 173,
		count: 9,
		width: {
			min: 0.18,
			max: 0.5,
		},
		intensity: {
			min: 0.35,
			max: 1,
		},
		strength: 0.6,
		softness: 0.9,
		angle: 65,
		cycles: 24,
	},
	timing: {
		midnight: {
			time: 0,
			duration: 90,
		},
		dawn: {
			time: 360,
			duration: 90,
		},
		noon: {
			time: 720,
			duration: 90,
		},
		dusk: {
			time: 1080,
			duration: 90,
		},
	},
	day: {
		board: {
			a: "#C4B79C",
			b: "#AD9E82",
			brightness: 1.08,
			saturation: 1.12,
		},
		ambient: {
			color: "#FFE6BE",
			intensity: 0.12,
		},
		band: {
			color: "#FFF0C4",
			intensity: 0.2,
			width: 0.7,
			softness: 0.9,
		},
		shadow: {
			color: "#201322",
			intensity: 0.5,
			length: 1,
		},
	},
	night: {
		board: {
			a: "#72748D",
			b: "#62647C",
			brightness: 0.82,
			saturation: 0.65,
		},
		ambient: {
			color: "#36436F",
			intensity: 0.5,
		},
		band: {
			color: "#9CB8F0",
			intensity: 0.12,
			width: 0.6,
			softness: 0.95,
		},
		shadow: {
			color: "#061325",
			intensity: 0.38,
			length: 0.86,
		},
	},
	dawn: {
		color: "#FFBD72",
		intensity: 0.38,
	},
	dusk: {
		color: "#FF547E",
		intensity: 0.65,
	},
} as const satisfies AtmosphereLightingSchema.Type;
