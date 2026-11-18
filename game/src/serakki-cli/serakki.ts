import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { Command, Flag } from "effect/cli";

import { DiagnosticsCommand } from "~/serakki-cli/command/DiagnosticsCommand";
import { StudioImportCommand } from "~/serakki-cli/command/StudioImportCommand";
import { StudioReplaceCommand } from "~/serakki-cli/command/StudioReplaceCommand";
import { BuildCommand } from "~/serakki-cli/command/BuildCommand";
import { ProjectCommand } from "~/serakki-cli/command/ProjectCommand";
import { ReplayCommand } from "~/serakki-cli/command/ReplayCommand";
import { SchemaCommand } from "~/serakki-cli/command/SchemaCommand";
import { ValidateCommand } from "~/serakki-cli/command/ValidateCommand";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { createNativeEngineImageLayer } from "~/engine-worker/layer/createNativeEngineImageLayer";
import { Layer } from "effect";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const addonPathFx = Effect.sync(() =>
	process.versions.electron === undefined
		? (process.env.SERAKKI_ENGINE_ADDON ??
			join(dirname(fileURLToPath(import.meta.url)), "serakki-engine.node"))
		: join(process.resourcesPath, "engine", "serakki-engine.node"),
);

const GameCommand = Command.make("game")
	.pipe(
		Command.withSubcommands([
			ReplayCommand,
			BuildCommand({
				input: ".",
			}),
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
		createNativeEngineImageLayer(addonPathFx).pipe(Layer.provideMerge(NodeServices.layer)),
	),
	NodeRuntime.runMain,
);
