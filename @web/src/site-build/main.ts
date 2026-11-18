import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { prepareWebsiteFx } from "./fx/prepareWebsiteFx";
import { NodeWasmEngineLayer } from "~web/engine-worker/layer/NodeWasmEngineLayer";
import { Layer } from "effect";

prepareWebsiteFx({
	project: process.argv[2],
}).pipe(
	Effect.provide(NodeWasmEngineLayer.pipe(Layer.provideMerge(NodeServices.layer))),
	NodeRuntime.runMain,
);
