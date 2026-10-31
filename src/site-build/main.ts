import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { prepareWebsiteFx } from "./fx/prepareWebsiteFx";

prepareWebsiteFx({
	project: process.argv[2],
}).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
