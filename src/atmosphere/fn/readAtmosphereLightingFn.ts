import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";
import type { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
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

/** Reference phase coordinates keep the arc aligned with authored dawn/noon/dusk, including midnight wrap. */
const readMovingBodyFn = (
	body: BodyShadowSchema.Type | undefined,
	elapsed: number,
	strength: number,
): readonly BodyShadowSchema.Type[] => {
	if (body === undefined || strength <= 0) return [];
	// Travel to the zenith, hold during noon/midnight, then travel to the end of the opposite transition.
	const progress =
		elapsed < 360 ? smoothFn(elapsed / 360) * 0.5 : 0.5 + smoothFn((elapsed - 450) / 360) * 0.5;
	return [
		{
			angle: (body.angle + (progress - 0.5) * 120 + 360) % 360,
			strength: body.strength * strength,
		},
	];
};

/** Samples independent ground and Item illumination from the one visible engine time. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
): AtmosphereLighting => {
	if (lighting === undefined || lighting.type === "off")
		return {
			bodies: [],
			board: {
				color: 0xffffff,
				intensity: 0,
			},
			items: {
				color: 0xffffff,
				intensity: 0,
			},
			maxBrightness: lighting?.maxBrightness ?? 0.9,
			shadowCapacity: lighting?.shadowCapacity ?? 1,
		};
	if (lighting.type === "fixed")
		return {
			bodies:
				lighting.frame.body === undefined
					? []
					: [
							lighting.frame.body,
						],
			board: readAmbientFn(lighting.frame.board),
			items: readAmbientFn(lighting.frame.items),
			maxBrightness: lighting.maxBrightness,
			shadowCapacity: lighting.shadowCapacity,
		};
	const time = readAtmosphereCyclePositionFn(lighting.timing, gameTime);
	const daylight = smoothFn((time - 360) / 90) * (1 - smoothFn((time - 1080) / 90));
	return {
		bodies: [
			...readMovingBodyFn(lighting.day.body, (time - 360 + 1440) % 1440, daylight),
			...readMovingBodyFn(lighting.night.body, (time - 1080 + 1440) % 1440, 1 - daylight),
		],
		board: mixAmbientFn(lighting.night.board, lighting.day.board, daylight),
		items: mixAmbientFn(lighting.night.items, lighting.day.items, daylight),
		maxBrightness: lighting.maxBrightness,
		shadowCapacity: lighting.shadowCapacity,
	};
};
