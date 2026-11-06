import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

const dawn = {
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
} satisfies AtmosphereLightingFrameSchema.Type;

const noon = {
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
} satisfies AtmosphereLightingFrameSchema.Type;

const dusk = {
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
} satisfies AtmosphereLightingFrameSchema.Type;

const midnight = {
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
} satisfies AtmosphereLightingFrameSchema.Type;

const day = {
	maxBrightness: 0.9,
	bloom: 0.015,
	saturation: 1,
	board: {
		color: "#FFF4FA",
		intensity: 0.65,
	},
	items: {
		color: "#FFF4FA",
		intensity: 0.65,
	},
} satisfies AtmosphereLightingFrameSchema.Type;

const night = {
	maxBrightness: 0.9,
	bloom: 0,
	saturation: 0.8,
	board: {
		color: "#7674A8",
		intensity: 0.025,
	},
	items: {
		color: "#7674A8",
		intensity: 0.025,
	},
} satisfies AtmosphereLightingFrameSchema.Type;

const blend = {
	duration: 45,
	angle: 18,
	irregularity: 0,
} as const;

/** Outdoor palette with explicit shadow direction at every authored point. */
export const DefaultAtmosphereLighting = {
	shadowCapacity: 1,
	frames: [
		{
			uid: "midnight",
			title: "Midnight",
			time: 0,
			blend: {
				...blend,
			},
			frame: {
				...midnight,
				body: {
					angle: 225,
					strength: 0.18,
				},
			},
		},
		{
			uid: "late-night",
			title: "Late night",
			time: 90,
			blend: {
				...blend,
			},
			frame: {
				...night,
				body: {
					angle: 240,
					strength: 0.18,
				},
			},
		},
		{
			uid: "dawn",
			title: "Dawn",
			time: 360,
			blend: {
				...blend,
			},
			frame: {
				...dawn,
				body: {
					angle: 180,
					strength: 0.14,
				},
			},
		},
		{
			uid: "morning",
			title: "Morning",
			time: 450,
			blend: {
				...blend,
			},
			frame: {
				...day,
				body: {
					angle: 180,
					strength: 0.28,
				},
			},
		},
		{
			uid: "noon",
			title: "Noon",
			time: 720,
			blend: {
				...blend,
			},
			frame: {
				...noon,
				body: {
					angle: 225,
					strength: 0.28,
				},
			},
		},
		{
			uid: "afternoon",
			title: "Afternoon",
			time: 810,
			blend: {
				...blend,
			},
			frame: {
				...day,
				body: {
					angle: 240,
					strength: 0.28,
				},
			},
		},
		{
			uid: "dusk",
			title: "Dusk",
			time: 1080,
			blend: {
				...blend,
			},
			frame: {
				...dusk,
				body: {
					angle: 180,
					strength: 0.09,
				},
			},
		},
		{
			uid: "night",
			title: "Night",
			time: 1170,
			blend: {
				...blend,
			},
			frame: {
				...night,
				body: {
					angle: 180,
					strength: 0.18,
				},
			},
		},
	],
} satisfies AtmosphereLightingSchema.Type;
