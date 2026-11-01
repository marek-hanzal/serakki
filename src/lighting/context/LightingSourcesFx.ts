import { Context, type Effect } from "effect";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PointLight } from "~/lighting/type/PointLight";

/** Optional source preparation shared by reads of one immutable world. */
export class LightingSourcesFx extends Context.Service<
	LightingSourcesFx,
	LightingSourcesFx.Service
>()("LightingSourcesFx") {
	//
}

export namespace LightingSourcesFx {
	export interface Service {
		readonly runtime: RuntimeSchema.Type;
		readonly readFx: (space: IdSchema.Type) => Effect.Effect<readonly PointLight[]>;
	}
}
