import * as NodeServices from "@effect/platform-node/NodeServices";
import { Layer, ManagedRuntime } from "effect";
import { NodeWasmEngineLayer } from "~/engine-worker/layer/NodeWasmEngineLayer";

/**
 * One process-lifetime Effect root for Electron main programs and callbacks.
 * Electron callbacks share this runtime and its Node services.
 */
export const ElectronMainRuntime = ManagedRuntime.make(
	NodeWasmEngineLayer.pipe(Layer.provideMerge(NodeServices.layer)),
);
