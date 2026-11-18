import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Layer } from "effect";
import { Command } from "effect/cli";
import { createNativeEngineImageLayer } from "~/engine-worker/layer/createNativeEngineImageLayer";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { GameDirectoryCommand } from "./GameDirectoryCommand";

const addonPathFx = Effect.try(() => {
	const addon = process.env.SERAKKI_ENGINE_ADDON;
	if (addon === undefined) throw new Error("Select a native addon for game-directory admission.");
	return addon;
});

Command.run(GameDirectoryCommand, {
	version: SerakkiAppVersion,
}).pipe(
	Effect.provide(
		createNativeEngineImageLayer(addonPathFx).pipe(Layer.provideMerge(NodeServices.layer)),
	),
	NodeRuntime.runMain,
);
