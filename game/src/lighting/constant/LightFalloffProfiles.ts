import type { LightFalloffSchema } from "~/lighting/schema/LightFalloffSchema";

/** Ascending polynomial coefficients over distance/radius. Shared by CPU sampling and WGSL generation. */
export const LightFalloffProfiles = {
	physical: {
		index: 0,
		title: "Physical",
		description: "Strong near the source, softened inverse-square falloff and a smooth edge.",
		coefficients: [
			1,
			0,
			0,
			0,
			-2,
			0,
			0,
			0,
			1,
		],
		inverseSquare: true,
	},
	linear: {
		index: 1,
		title: "Linear",
		description: "Even, straight falloff from the source to its outer radius.",
		coefficients: [
			1,
			-1,
		],
		inverseSquare: false,
	},
	soft: {
		index: 2,
		title: "Soft",
		description: "Broad, gentle light with a smooth fade at both ends.",
		coefficients: [
			1,
			0,
			-3,
			2,
		],
		inverseSquare: false,
	},
	ring: {
		index: 3,
		title: "Ring",
		description: "Dark at the source, brightest halfway out, then fading to zero.",
		coefficients: [
			0,
			0,
			16,
			-32,
			16,
		],
		inverseSquare: false,
	},
} as const satisfies Record<
	LightFalloffSchema.Type,
	{
		readonly index: number;
		readonly title: string;
		readonly description: string;
		readonly coefficients: readonly number[];
		readonly inverseSquare: boolean;
	}
>;
