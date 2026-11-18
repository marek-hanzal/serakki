import { Effect, Layer } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { loadNodeWasmGameEngineFx } from "~test/engine-worker/support/loadNodeWasmGameEngineFx";

/** The test root owns one real image, independently of fake project I/O and browser asset URLs. */
export const TestEngineImageLayer = Layer.effect(
	EngineImage,
	Effect.gen(function* () {
		const loadFx = yield* Effect.cached(
			loadNodeWasmGameEngineFx().pipe(Effect.provide(NodeServices.layer)),
		);
		return {
			loadFx,
		};
	}),
);
