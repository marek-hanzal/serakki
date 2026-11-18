import * as NodeServices from "@effect/platform-node/NodeServices";
import { Layer, ManagedRuntime } from "effect";
import { createNativeEngineImageLayer } from "~/engine-worker/layer/createNativeEngineImageLayer";
import { readDesktopEngineAddonPathFx } from "./readDesktopEngineAddonPathFx";

/**
 * One process-lifetime Effect root for Electron main programs and callbacks.
 * Electron callbacks share this runtime and its Node services.
 */
export const ElectronMainRuntime = ManagedRuntime.make(
	createNativeEngineImageLayer(readDesktopEngineAddonPathFx).pipe(
		Layer.provideMerge(NodeServices.layer),
	),
);
