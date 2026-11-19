import { StudioPlayCommand } from "~cli/serakki-cli/command/StudioPlayCommand";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { Command, Flag } from "effect/cli";

import { DiagnosticsCommand } from "~cli/serakki-cli/command/DiagnosticsCommand";
import { StudioImportCommand } from "~cli/serakki-cli/command/StudioImportCommand";
import { StudioReplaceCommand } from "~cli/serakki-cli/command/StudioReplaceCommand";
import { BuildCommand } from "~cli/serakki-cli/command/BuildCommand";
import { BundleCommand } from "~cli/serakki-cli/command/BundleCommand";
import { ProjectCommand } from "~cli/serakki-cli/command/ProjectCommand";
import { ReplayCommand } from "~cli/serakki-cli/command/ReplayCommand";
import { SchemaCommand } from "~cli/serakki-cli/command/SchemaCommand";
import { ValidateCommand } from "~cli/serakki-cli/command/ValidateCommand";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { createNativeEngineImageLayer } from "~/engine-worker/layer/createNativeEngineImageLayer";
import { Layer } from "effect";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const enginePathFx = Effect.sync(
	() =>
		process.env.SERAKKI_ENGINE ??
		join(dirname(fileURLToPath(import.meta.url)), "serakki-engine.node"),
);

const GameCommand = Command.make("game")
	.pipe(
		Command.withSubcommands([
			ReplayCommand,
			BuildCommand({
				input: ".",
			}),
			BundleCommand,
			SchemaCommand({
				output: "schema.json",
			}),
			ValidateCommand({
				input: ".",
			}),
		]),
	)
	.pipe(Command.withDescription("Game authoring, validation and build commands."));

const StudioCommand = Command.make("studio")
	.pipe(
		Command.withSubcommands([
			StudioImportCommand,
			StudioReplaceCommand,
			StudioPlayCommand,
		]),
	)
	.pipe(Command.withDescription("Studio project commands."));

const SerakkiCommand = Command.make("serakki-cli")
	.pipe(
		Command.withSharedFlags({
			data: Flag.String("data").pipe(
				Flag.optional,
				Flag.withDescription(
					"User data directory for saves, settings, Studio projects and diagnostics.",
				),
			),
		}),
	)
	.pipe(
		Command.withSubcommands([
			DiagnosticsCommand,
			StudioCommand,
			GameCommand,
			ProjectCommand,
		]),
	)
	.pipe(Command.withDescription("Serakki game authoring and game commands."));

Command.run(SerakkiCommand, {
	version: SerakkiAppVersion,
}).pipe(
	Effect.provide(
		createNativeEngineImageLayer(enginePathFx).pipe(Layer.provideMerge(NodeServices.layer)),
	),
	NodeRuntime.runMain,
);
