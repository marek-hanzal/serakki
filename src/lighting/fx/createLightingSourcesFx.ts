import { Effect } from "effect";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import type { PointLight } from "~/lighting/type/PointLight";
import { prepareLightingSourcesFn } from "~/lighting/fn/prepareLightingSourcesFn";

/** Sources keep Runtime order and expire with the caller's snapshot; no tile results or history are retained. */
export const createLightingSourcesFx = (runtime: RuntimeSchema.Type) =>
	Effect.sync((): LightingSourcesFx.Service => {
		let bySpace: ReadonlyMap<IdSchema.Type, readonly PointLight[]> | undefined;
		return {
			runtime,
			readFx: (space) =>
				Effect.sync(() => {
					bySpace ??= prepareLightingSourcesFn(runtime);
					return bySpace.get(space) ?? [];
				}),
		};
	});
