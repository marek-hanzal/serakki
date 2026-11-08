import type { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";

/** Fixed noon environment and upper-left test light for static Material and Detail captures. */
export const MaterialThumbnailLighting = {
	lighting: {
		shadowCapacity: 1,
		phases: [
			{
				uid: "phase-0",
				title: "All day",
				time: 0,
				blend: {
					duration: 0,
				},
				frame: {
					maxBrightness: 1,
					bloom: 0,
					saturation: 1,
					board: {
						color: "#FFFFFF",
						intensity: 0.12,
					},
					items: {
						color: "#FFFFFF",
						intensity: 0.12,
					},
				},
			},
		],
	},
	time: 720,
	lights: [
		{
			id: "material-preview-light",
			ownerId: "material-preview-light",
			x: 1.5 - Math.SQRT1_2 * 0.75,
			y: 1.5 - Math.SQRT1_2 * 0.75,
			color: 0xffffff,
			intensity: 3,
			radius: 5,
			saturation: 1,
			itemTint: {
				color: 0xffffff,
				intensity: 1,
			},
		},
	],
} as const satisfies Omit<createAtmospherePreviewFx.Frame, "items">;
