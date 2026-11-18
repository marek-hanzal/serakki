import { Effect, Layer } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { loadWasmGameEngineFx } from "~web/engine-worker/fx/loadWasmGameEngineFx";

/** A renderer document admits the image once; each cold validation owns its C++ world. */
export const BrowserWasmEngineLayer = Layer.effect(
	EngineImage,
	Effect.map(Effect.cached(loadWasmGameEngineFx()), (loadFx) => ({
		loadFx,
	})),
);
