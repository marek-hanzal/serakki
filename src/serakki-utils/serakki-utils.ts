import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { Command } from "effect/cli";

import { GameDirectoryCommand } from "~/serakki-utils/command/GameDirectoryCommand";
import { RepositoryCommand } from "~/serakki-utils/command/RepositoryCommand";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { NodeWasmEngineLayer } from "~/engine-worker/layer/NodeWasmEngineLayer";
import { Layer } from "effect";

const SerakkiUtilsCommand = Command.make("serakki-utils").pipe(
	Command.withSubcommands([
		GameDirectoryCommand,
		RepositoryCommand,
	]),
	Command.withDescription("Source-only Serakki repository maintenance commands."),
);

Command.run(SerakkiUtilsCommand, {
	version: SerakkiAppVersion,
}).pipe(
	Effect.provide(NodeWasmEngineLayer.pipe(Layer.provideMerge(NodeServices.layer))),
	NodeRuntime.runMain,
);
