import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Explicit creation preset; persisted definitions carry the complete chosen settings. */
export const DefaultAtmosphereLighting = {
	type: "cycle",
	maxBrightness: 0.9,
	shadowCapacity: 1,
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
		body: {
			angle: 270,
			strength: 0.18,
		},
		board: {
			color: "#7674A8",
			intensity: 0.12,
		},
		items: {
			color: "#7674A8",
			intensity: 0.12,
		},
	},
} as const satisfies AtmosphereLightingSchema.Type;
