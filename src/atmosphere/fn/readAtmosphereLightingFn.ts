import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";
import type { Light } from "~/lighting/type/Light";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";

const colorFn = (color: string) => Number.parseInt(color.slice(1), 16);
const smoothFn = (value: number) => {
	const progress = Math.max(0, Math.min(1, value));
	return progress * progress * (3 - 2 * progress);
};
const mixFn = (a: number, b: number, progress: number) => a + (b - a) * progress;
const mixColorFn = (a: number, b: number, progress: number) => {
	const red = Math.round(mixFn((a >> 16) & 255, (b >> 16) & 255, progress));
	const green = Math.round(mixFn((a >> 8) & 255, (b >> 8) & 255, progress));
	const blue = Math.round(mixFn(a & 255, b & 255, progress));
	return (red << 16) | (green << 8) | blue;
};

const readAmbientFn = (ambient: AtmosphereAmbientSchema.Type): Light => ({
	color: colorFn(ambient.color),
	intensity: ambient.intensity,
});
const mixAmbientFn = (
	night: AtmosphereAmbientSchema.Type,
	day: AtmosphereAmbientSchema.Type,
	progress: number,
): Light => ({
	color: mixColorFn(colorFn(night.color), colorFn(day.color), progress),
	intensity: mixFn(night.intensity, day.intensity, progress),
});

/** Samples independent ground and Item illumination from the one visible engine time. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
): AtmosphereLighting => {
	if (lighting === undefined || lighting.type === "off")
		return {
			board: {
				color: 0xffffff,
				intensity: 0,
			},
			items: {
				color: 0xffffff,
				intensity: 0,
			},
			maxBrightness: lighting?.maxBrightness ?? 0.9,
		};
	if (lighting.type === "fixed")
		return {
			board: readAmbientFn(lighting.frame.board),
			items: readAmbientFn(lighting.frame.items),
			maxBrightness: lighting.maxBrightness,
		};
	const time = readAtmosphereCyclePositionFn(lighting.timing, gameTime);
	const daylight = smoothFn((time - 360) / 90) * (1 - smoothFn((time - 1080) / 90));
	return {
		board: mixAmbientFn(lighting.night.board, lighting.day.board, daylight),
		items: mixAmbientFn(lighting.night.items, lighting.day.items, daylight),
		maxBrightness: lighting.maxBrightness,
	};
};
