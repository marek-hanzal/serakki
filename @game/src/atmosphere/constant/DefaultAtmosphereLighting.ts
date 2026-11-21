import { GameClock } from "~/game-time/constant/GameClock";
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
	durationMs: 45 * GameClock.MinuteMs,
} as const;

/** Outdoor palette with clock-driven celestial lighting and phase-authored strength. */
export const DefaultAtmosphereLighting = {
	shadowCapacity: 1,
	phases: [
		{
			uid: 1,
			title: "Midnight",
			timeOfDayMs: 0,
			blend: {
				...blend,
			},
			frame: {
				...midnight,
				body: {
					strength: 0.18,
				},
			},
		},
		{
			uid: 2,
			title: "Late night",
			timeOfDayMs: 90 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...night,
				body: {
					strength: 0.18,
				},
			},
		},
		{
			uid: 3,
			title: "Dawn",
			timeOfDayMs: 360 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...dawn,
				body: {
					strength: 0.14,
				},
			},
		},
		{
			uid: 4,
			title: "Morning",
			timeOfDayMs: 450 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...day,
				body: {
					strength: 0.28,
				},
			},
		},
		{
			uid: 5,
			title: "Noon",
			timeOfDayMs: 720 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...noon,
				body: {
					strength: 0.28,
				},
			},
		},
		{
			uid: 6,
			title: "Afternoon",
			timeOfDayMs: 810 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...day,
				body: {
					strength: 0.28,
				},
			},
		},
		{
			uid: 7,
			title: "Dusk",
			timeOfDayMs: 1080 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...dusk,
				body: {
					strength: 0.09,
				},
			},
		},
		{
			uid: 8,
			title: "Night",
			timeOfDayMs: 1170 * GameClock.MinuteMs,
			blend: {
				...blend,
			},
			frame: {
				...night,
				body: {
					strength: 0.18,
				},
			},
		},
	],
} satisfies AtmosphereLightingSchema.Type;
