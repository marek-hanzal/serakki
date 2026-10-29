import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { readArtworkShadowLightingFn } from "~/tile-rendering/fn/readArtworkShadowLightingFn";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";

const emptyBand: AtmosphereLighting.Band = {
	x: 0.5,
	y: 0.5,
	angle: 0,
	width: 1,
	softness: 1,
	color: 0xffffff,
	alpha: 0,
};
const emptyShadow = {
	color: 0,
	alpha: 0,
	length: 1,
	offset: 0,
};
const unlit: AtmosphereLighting = {
	board: undefined,
	ambient: {
		color: 0xffffff,
		alpha: 0,
	},
	sun: emptyBand,
	moon: emptyBand,
	twilight: emptyBand,
	variation: undefined,
	shadows: {
		day: emptyShadow,
		night: emptyShadow,
	},
};
const colorFn = (color: string) => Number.parseInt(color.slice(1), 16);
const smoothFn = (value: number) => {
	const p = Math.max(0, Math.min(1, value));
	return p * p * (3 - 2 * p);
};
const mixFn = (a: number, b: number, p: number) => a + (b - a) * p;
const mixColorFn = (a: number, b: number, p: number) => {
	const r = Math.round(mixFn((a >> 16) & 255, (b >> 16) & 255, p));
	const g = Math.round(mixFn((a >> 8) & 255, (b >> 8) & 255, p));
	const blue = Math.round(mixFn(a & 255, b & 255, p));
	return (r << 16) | (g << 8) | blue;
};
const boardColorFn = (color: string, board: AtmosphereLightingFrameSchema.Type["board"]) => {
	const rgb = colorFn(color);
	const r = (rgb >> 16) & 255;
	const g = (rgb >> 8) & 255;
	const b = rgb & 255;
	const gray = r * 0.2126 + g * 0.7152 + b * 0.0722;
	const channelFn = (value: number) =>
		Math.round(
			Math.max(
				0,
				Math.min(255, (gray + (value - gray) * board.saturation) * board.brightness),
			),
		);
	return (channelFn(r) << 16) | (channelFn(g) << 8) | channelFn(b);
};
const bandFn = (
	frame: AtmosphereLightingFrameSchema.Type,
	elapsed: number,
): AtmosphereLighting.Band => {
	const progress = Math.max(0, Math.min(1, elapsed / 810));
	const direction = Math.cos(progress * Math.PI);
	return {
		x: 0.5 - direction * 0.65,
		y: 0.5 + Math.sin(progress * Math.PI) * 0.08,
		angle: direction * -0.48,
		width: frame.band.width,
		softness: frame.band.softness,
		color: colorFn(frame.band.color),
		alpha: frame.band.intensity * smoothFn(elapsed / 90) * (1 - smoothFn((elapsed - 720) / 90)),
	};
};

/** Resolves a complete world-space treatment from authored settings and the one visible engine time. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
): AtmosphereLighting => {
	if (lighting === undefined || lighting.type === "off") return unlit;
	if (lighting.type === "fixed") {
		const { frame, position } = lighting;
		return {
			board: {
				a: boardColorFn(frame.board.a, frame.board),
				b: boardColorFn(frame.board.b, frame.board),
			},
			ambient: {
				color: colorFn(frame.ambient.color),
				alpha: frame.ambient.intensity,
			},
			sun: {
				width: frame.band.width,
				softness: frame.band.softness,
				color: colorFn(frame.band.color),
				alpha: frame.band.intensity,
				x: position.x,
				y: position.y,
				angle: (position.angle * Math.PI) / 180,
			},
			moon: emptyBand,
			twilight: emptyBand,
			variation: {
				settings: lighting.variation,
				phase: (gameTime / 1440) * Math.PI * 2 * lighting.variation.cycles,
			},
			shadows: {
				day: {
					color: colorFn(frame.shadow.color),
					alpha: frame.shadow.intensity,
					length: frame.shadow.length,
					offset: lighting.shadowOffset,
				},
				night: emptyShadow,
			},
		};
	}
	const { day, night } = lighting;
	const time = readAtmosphereCyclePositionFn(lighting.timing, gameTime);
	const daylight = smoothFn((time - 360) / 90) * (1 - smoothFn((time - 1080) / 90));
	const dawn = Math.max(0, Math.min(1, (time - 360) / 90));
	const dusk = Math.max(0, Math.min(1, (time - 1080) / 90));
	const dawnWeight = dawn > 0 && dawn < 1 ? Math.sin(dawn * Math.PI) ** 2 : 0;
	const duskWeight = dusk > 0 && dusk < 1 ? Math.sin(dusk * Math.PI) ** 2 : 0;
	const accent = duskWeight > dawnWeight ? lighting.dusk : lighting.dawn;
	const progress = duskWeight > dawnWeight ? dusk : dawn;
	return {
		board: {
			a: mixColorFn(
				boardColorFn(night.board.a, night.board),
				boardColorFn(day.board.a, day.board),
				daylight,
			),
			b: mixColorFn(
				boardColorFn(night.board.b, night.board),
				boardColorFn(day.board.b, day.board),
				daylight,
			),
		},
		ambient: {
			color: mixColorFn(colorFn(night.ambient.color), colorFn(day.ambient.color), daylight),
			alpha: mixFn(night.ambient.intensity, day.ambient.intensity, daylight),
		},
		sun: bandFn(day, time - 360),
		moon: bandFn(night, (time + 360) % 1440),
		twilight: {
			x: mixFn(-0.12, 1.12, progress),
			y: 0.48,
			angle: duskWeight > dawnWeight ? -0.38 : 0.42,
			width: 1.05,
			softness: 0.95,
			color: colorFn(accent.color),
			alpha: accent.intensity * Math.max(dawnWeight, duskWeight),
		},
		shadows: readArtworkShadowLightingFn(
			time,
			{
				shadow: colorFn(day.shadow.color),
				nightShadow: colorFn(night.shadow.color),
			},
			{
				day: day.shadow,
				night: night.shadow,
			},
		),
		variation: {
			settings: lighting.variation,
			phase: (gameTime / 1440) * Math.PI * 2 * lighting.variation.cycles,
		},
	};
};
