import { match } from "ts-pattern";
import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { readAtmospherePhaseBlendFn } from "~/atmosphere/fn/readAtmospherePhaseBlendFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";

const smoothFn = (value: number) => {
	const p = Math.max(0, Math.min(1, value));
	return p * p * (3 - 2 * p);
};
const readFrameFn = (
	frame: AtmosphereLightingFrameSchema.Type,
	lighting: AtmosphereLightingSchema.Type,
): AtmosphereLighting => ({
	fog:
		frame.fog === undefined || frame.fog.density === 0
			? undefined
			: {
					...frame.fog,
					ambientColor: Number.parseInt(frame.fog.ambientColor.slice(1), 16),
				},
	boardOcclusionColor: Number.parseInt((frame.boardOcclusionColor ?? "#FFFFFF").slice(1), 16),
	bloom: frame.bloom,
	board: {
		color: Number.parseInt(frame.board.color.slice(1), 16),
		intensity: frame.board.intensity,
	},
	items: {
		color: Number.parseInt(frame.items.color.slice(1), 16),
		intensity: frame.items.intensity,
	},
	bodies:
		frame.body === undefined
			? []
			: [
					frame.body,
				],
	maxBrightness: frame.maxBrightness,
	saturation: frame.saturation,
	shadowCapacity: lighting.shadowCapacity,
});
const readMovingBodyFn = (
	body: BodyShadowSchema.Type | undefined,
	elapsed: number,
	strength: number,
): readonly BodyShadowSchema.Type[] => {
	if (body === undefined || strength <= 0) return [];
	// During dawn and dusk the outgoing body holds its end as the incoming body fades in at its start.
	const progress =
		elapsed < 360
			? smoothFn((elapsed - 90) / 270) * 0.5
			: 0.5 + smoothFn((elapsed - 450) / 270) * 0.5;
	return [
		{
			angle: (body.angle + (progress - 0.5) * 90 + 360) % 360,
			strength: body.strength * strength,
		},
	];
};

/** Shared engine/render sample. Spatial coordinates stay normalized to the whole Board through camera movement. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
	position: AtmosphereSamplePosition = {
		x: 0.5,
		y: 0.5,
		aspectRatio: 1,
	},
): AtmosphereLighting =>
	match(lighting)
		.with(
			undefined,
			{
				type: "off",
			},
			(lighting) => ({
				fog:
					lighting?.fog === undefined || lighting.fog.density === 0
						? undefined
						: {
								...lighting.fog,
								ambientColor: Number.parseInt(
									lighting.fog.ambientColor.slice(1),
									16,
								),
							},
				boardOcclusionColor: Number.parseInt(
					(lighting?.boardOcclusionColor ?? "#FFFFFF").slice(1),
					16,
				),
				bloom: 0,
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
				saturation: 1,
				shadowCapacity: lighting?.shadowCapacity ?? 1,
			}),
		)
		.with(
			{
				type: "fixed",
			},
			(lighting) => readFrameFn(lighting.frame, lighting),
		)
		.with(
			{
				type: "cycle",
			},
			(lighting) => {
				const { time, daylight, frames } = readAtmospherePhaseBlendFn(
					lighting,
					gameTime,
					position,
				);
				const sample = blendAtmosphereLightingFn(
					frames.map(({ phase, weight }) => ({
						lighting: readFrameFn(lighting[phase], lighting),
						weight,
					})),
				);
				return {
					...sample,
					bodies: [
						...readMovingBodyFn(
							lighting.day.body,
							(time - 360 + 1440) % 1440,
							daylight,
						),
						...readMovingBodyFn(
							lighting.night.body,
							(time - 1080 + 1440) % 1440,
							1 - daylight,
						),
					],
				};
			},
		)
		.exhaustive();
