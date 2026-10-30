import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Creation preset only; portable projects retain their explicitly authored environment. */
export const DefaultAtmosphereLighting = {
	type: "cycle",
	shadowCapacity: 1,
	timing: {
		midnight: {
			time: 0,
			duration: 90,
			width: 1,
		},
		dawn: {
			time: 360,
			duration: 90,
			width: 1,
		},
		noon: {
			time: 720,
			duration: 90,
			width: 1,
		},
		dusk: {
			time: 1080,
			duration: 90,
			width: 1,
		},
	},
	sweep: {
		angle: 18,
		irregularity: 0,
	},
	dawn: {
		maxBrightness: 0.9,
		bloom: 0.04,
		saturation: 0.9,
		board: {
			color: "#FFC590",
			intensity: 0.28,
		},
		items: {
			color: "#FFD1AA",
			intensity: 0.3,
		},
	},
	noon: {
		maxBrightness: 1,
		bloom: 0.6,
		saturation: 1,
		board: {
			color: "#FFF9F0",
			intensity: 0.76,
		},
		items: {
			color: "#FFFBF5",
			intensity: 0.86,
		},
	},
	dusk: {
		maxBrightness: 0.9,
		bloom: 0.06,
		saturation: 0.9,
		board: {
			color: "#FF705D",
			intensity: 0.22,
		},
		items: {
			color: "#FF9A79",
			intensity: 0.25,
		},
	},
	midnight: {
		maxBrightness: 0.9,
		bloom: 0.025,
		saturation: 0.65,
		board: {
			color: "#A9C4FF",
			intensity: 0.04,
		},
		items: {
			color: "#64639D",
			intensity: 0.018,
		},
	},
	day: {
		maxBrightness: 0.9,
		bloom: 0.015,
		saturation: 1,
		body: {
			angle: 270,
			strength: 0.28,
		},
		board: {
			color: "#FFF4FA",
			intensity: 0.65,
		},
		items: {
			color: "#FFF4FA",
			intensity: 0.65,
		},
	},
	night: {
		maxBrightness: 0.9,
		bloom: 0,
		saturation: 0.8,
		body: {
			angle: 270,
			strength: 0.18,
		},
		board: {
			color: "#7674A8",
			intensity: 0.025,
		},
		items: {
			color: "#7674A8",
			intensity: 0.025,
		},
	},
} as const satisfies AtmosphereLightingSchema.Type;
