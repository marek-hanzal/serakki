import { Effect, Layer } from "effect";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";

/** Cache admission of the selected addon. Each caller still owns its C++ World. */
export const createNativeEngineImageLayer = (addonPathFx: Effect.Effect<string, unknown>) =>
	Layer.effect(
		EngineImage,
		Effect.map(
			Effect.cached(Effect.flatMap(addonPathFx, loadNativeGameEngineFx)),
			(loadFx) => ({
				loadFx,
			}),
		),
	);
