import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Creation preset only; portable projects retain their explicitly authored environment. */
export const DefaultAtmosphereLighting = {
	type: "cycle",
	maxBrightness: 0.9,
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
		saturation: 0.95,
		board: {
			color: "#FFE4AC",
			intensity: 0.55,
		},
		items: {
			color: "#FFECC5",
			intensity: 0.6,
		},
	},
	dusk: {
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
		saturation: 0.65,
		board: {
			color: "#45417F",
			intensity: 0.012,
		},
		items: {
			color: "#64639D",
			intensity: 0.018,
		},
	},
	day: {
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
