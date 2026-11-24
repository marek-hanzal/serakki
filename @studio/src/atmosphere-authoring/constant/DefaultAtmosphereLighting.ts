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

const phases = [
	[
		"Midnight",
		0,
		midnight,
		0.18,
	],
	[
		"Late night",
		90,
		night,
		0.18,
	],
	[
		"Dawn",
		360,
		dawn,
		0.14,
	],
	[
		"Morning",
		450,
		day,
		0.28,
	],
	[
		"Noon",
		720,
		noon,
		0.28,
	],
	[
		"Afternoon",
		810,
		day,
		0.28,
	],
	[
		"Dusk",
		1080,
		dusk,
		0.09,
	],
	[
		"Night",
		1170,
		night,
		0.18,
	],
] as const;

/** Outdoor palette with clock-driven celestial lighting and phase-authored strength. */
export const DefaultAtmosphereLighting = {
	shadowCapacity: 1,
	phases: phases.map(([title, minute, frame, strength], index) => ({
		uid: index + 1,
		title,
		timeOfDayMs: minute * GameClock.MinuteMs,
		blend: {
			durationMs: 45 * GameClock.MinuteMs,
		},
		frame: {
			...frame,
			body: {
				strength,
			},
		},
	})),
} satisfies AtmosphereLightingSchema.Type;
