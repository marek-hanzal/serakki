import { Effect, Option } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import { prepareLightingSourcesFn } from "~/lighting/fn/prepareLightingSourcesFn";
import { LightingLocationError } from "~/lighting/error/LightingLocationError";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Context supplies Space geometry/environment; the pinned Runtime supplies clock and local sources. */
export const readTileLightingFx = Effect.fn("readTileLightingFx")(function* (
	location: BoardLocationSchema.Type,
	contextRuntime?: RuntimeSchema.Type,
) {
	const parsed = BoardLocationSchema.safeParse(location);
	if (!parsed.success) return yield* Effect.fail(parsed.error);
	const config = yield* GameConfigFx;
	const runtime = yield* readRuntimeFx();
	const { space, position } = parsed.data;
	const geometry = yield* readBoardGeometryFx({
		runtime: contextRuntime ?? runtime,
		space,
	});
	if (
		!isSpaceCellFn({
			geometry,
			position,
		})
	)
		return yield* Effect.fail(
			new LightingLocationError({
				space,
				...position,
			}),
		);
	const prepared = Option.getOrUndefined(yield* Effect.serviceOption(LightingSourcesFx));
	// Context geometry may differ, but sources must belong to the exact pinned facts, never an older wave.
	const sources =
		prepared?.runtime === runtime
			? yield* prepared.readFx(space)
			: (prepareLightingSourcesFn(runtime, space).get(space) ?? []);
	const atmosphere = sampleAtmosphereEnvironmentFn(
		readSpaceAtmosphereFn({
			config,
			runtime: contextRuntime ?? runtime,
			space,
		}),
		runtime.time,
		{
			x: (position.x + 0.5) / geometry.width,
			aspectRatio: geometry.width / geometry.height,
			y: (position.y + 0.5) / geometry.height,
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
