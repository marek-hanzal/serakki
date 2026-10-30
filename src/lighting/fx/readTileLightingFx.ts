import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readBoardSizeFn } from "~/game-runtime/fn/readBoardSizeFn";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import type { PointLight } from "~/lighting/type/PointLight";
import { LightingLocationError } from "~/lighting/error/LightingLocationError";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

/** Incident light at a canonical cell center. Image silhouettes/contact shadows and visual fades never become gameplay state. */
export const readTileLightingFx = Effect.fn("readTileLightingFx")(function* (
	location: BoardLocationSchema.Type,
) {
	const parsed = BoardLocationSchema.safeParse(location);
	if (!parsed.success) return yield* Effect.fail(parsed.error);
	const config = yield* GameConfigFx;
	const runtime = yield* readRuntimeFx();
	const { space, position } = parsed.data;
	const size = readBoardSizeFn({
		config,
		runtime,
		space,
	});
	if (position.x >= size.width || position.y >= size.height)
		return yield* Effect.fail(
			new LightingLocationError({
				space,
				...position,
			}),
		);
	const sources: PointLight[] = [];
	for (const item of runtime.items) {
		const source = item.item.lighting?.source;
		if (
			item.location.scope !== "board" ||
			item.location.space !== space ||
			source === undefined ||
			source.intensity === 0
		)
			continue;
		sources.push({
			id: item.id,
			ownerId: item.id,
			x: item.location.position.x + 0.5,
			y: item.location.position.y + 0.5,
			color: Number.parseInt(source.color.slice(1), 16),
			intensity: source.intensity,
			radius: source.radius,
			saturation: source.saturation,
		});
	}
	const atmosphere = sampleAtmosphereEnvironmentFn(
		readSpaceAtmosphereFn({
			config,
			runtime,
			space,
		}),
		runtime.time,
		{
			x: (position.x + 0.5) / size.width,
			aspectRatio: size.width / size.height,
			y: (position.y + 0.5) / size.height,
		},
	);
	const point = readPointLightingFn({
		x: position.x + 0.5,
		y: position.y + 0.5,
		ambient: atmosphere.board,
		sources,
		maxBrightness: atmosphere.maxBrightness,
		saturation: atmosphere.saturation,
	});
	const ambient = readLightRadianceFn(atmosphere.board);
	const total = {
		red: ambient.red + point.radiance.red,
		green: ambient.green + point.radiance.green,
		blue: ambient.blue + point.radiance.blue,
	};
	return {
		time: runtime.time,
		location: parsed.data,
		atmosphere,
		ambient,
		local: point.radiance,
		total,
		illuminance: 0.2126 * total.red + 0.7152 * total.green + 0.0722 * total.blue,
		color: point.color,
		saturation: point.saturation,
		contributions: point.contributions,
	};
});
