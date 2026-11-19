import { Effect, Layer } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";

/** The test root owns one real image, independently of fake project I/O and browser asset URLs. */
export const TestEngineImageLayer = Layer.effect(
	EngineImage,
	Effect.gen(function* () {
		const loadFx = yield* Effect.cached(loadTestEngineBindingFx());
		return {
			loadFx,
		};
	}),
);
