import type { PointLightSchema } from "~/lighting/schema/PointLightSchema";

/** Starting points shared by Studio and the local lighting laboratory; each remains ordinary editable source data. */
export const PointLightPresets = [
	{
		title: "Fire",
		source: {
			color: "#FF9D45",
			saturation: 1,
			intensity: 5,
			radius: 8,
			selfTint: {
				color: "#FFD29A",
				strength: 2,
			},
			itemTint: {
				color: "#FFB867",
				strength: 1,
			},
		},
	},
	{
		title: "Campfire",
		source: {
			color: "#FFC184",
			saturation: 1,
			intensity: 2.4,
			radius: 6,
			selfTint: {
				color: "#FFE0B8",
				strength: 1.6,
			},
			itemTint: {
				color: "#FFC184",
				strength: 1,
			},
		},
	},
	{
		title: "Candle",
		source: {
			color: "#FFE1AF",
			saturation: 1,
			intensity: 0.18,
			radius: 2.5,
			selfTint: {
				color: "#FFE9BE",
				strength: 2.2,
			},
			itemTint: {
				color: "#FFE1AF",
				strength: 1,
			},
		},
	},
	{
		title: "Torch",
		source: {
			color: "#FFD5A3",
			saturation: 1,
			intensity: 4,
			radius: 7,
			selfTint: {
				color: "#FFF0D4",
				strength: 1.5,
			},
			itemTint: {
				color: "#FFD5A3",
				strength: 1,
			},
		},
	},
] as const satisfies readonly {
	readonly title: string;
	readonly source: PointLightSchema.Type;
}[];
