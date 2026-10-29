import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";

const smoothFractionFn = (value: number) => {
	const fraction = Math.max(0, Math.min(1, value));
	return fraction * fraction * (3 - 2 * fraction);
};

const readLightFn = (elapsed: number, color: number, strength: number, scale: number) => {
	const progress = Math.max(0, Math.min(1, elapsed / 810));
	const angle = progress * Math.PI;
	return {
		alpha:
			smoothFractionFn(elapsed / 90) *
			(1 - smoothFractionFn((elapsed - 720) / 90)) *
			strength,
		color,
		// The tip follows half an ellipse: long and oblique at the ends, short near the zenith.
		offset: Math.cos(angle) * 0.68,
		length: (1.08 - Math.sin(angle) * 0.38) * scale,
	};
};

/** Dawn and dusk overlap outgoing and incoming bodies on opposite sides of the artwork foot. */
export const readArtworkShadowLightingFn = (
	time: GameTimeSchema.Type,
	palette: Pick<PixiScenePalette, "shadow" | "nightShadow">,
	style = {
		day: {
			intensity: 0.5,
			length: 1,
		},
		night: {
			intensity: 0.38,
			length: 0.86,
		},
	},
): ArtworkShadowLighting => ({
	day: readLightFn(time - 360, palette.shadow, style.day.intensity, style.day.length),
	night: readLightFn(
		(time + 360) % 1440,
		palette.nightShadow,
		style.night.intensity,
		style.night.length,
	),
});
