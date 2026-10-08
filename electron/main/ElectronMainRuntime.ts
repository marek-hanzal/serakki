import * as NodeServices from "@effect/platform-node/NodeServices";
import { ManagedRuntime } from "effect";

/**
 * One process-lifetime Effect root for Electron main programs and callbacks.
 * Electron callbacks share this runtime and its Node services.
 */
export const ElectronMainRuntime = ManagedRuntime.make(NodeServices.layer);
