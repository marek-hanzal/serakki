import { Command, Flag } from "effect/cli";
import { Console, Effect } from "effect";

import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { printGameDiagnosticsForCliFx } from "~/serakki-cli/fx/printGameDiagnosticsForCliFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";

export namespace BuildCommand {
	export interface Props {
		input: string;
		name?: string;
	}
}

namespace runBuildCommandFx {
	export interface Props {
		readonly input: string;
		readonly silent: boolean;
		readonly skipValidation: boolean;
	}
}

const runBuildCommandFx = Effect.fn("runBuildCommandFx")(function* ({
	input,
	silent,
	skipValidation,
}: runBuildCommandFx.Props) {
	const result = yield* buildGameDirectoryFx({
		input,
		skipValidation,
	}).pipe(
		Effect.catch((error) =>
			error instanceof GameValidationError
				? printGameDiagnosticsForCliFx({
						diagnostics: error.diagnostics,
						silent,
					}).pipe(Effect.andThen(Effect.fail(error)))
				: Effect.fail(error),
		),
	);
	yield* printGameDiagnosticsForCliFx({
		diagnostics: result.diagnostics,
		silent,
	});

	yield* Console.log(`Building game v${result.version}.`);
	yield* Console.log(`Prepared ${result.json} JSON sources and ${result.resources} resources.`);
	yield* Console.log(`Wrote ${result.build} (${result.bytes} bytes).`);
});

/**
 * CLI command that builds one optimized portable game directory.
 */
export const BuildCommand = ({ input, name = "build" }: BuildCommand.Props) =>
	Command.make(
		name,
		{
			input: Flag.Directory("project").pipe(
				Flag.withDefault(input),
				Flag.withDescription("Portable project directory to build."),
			),
			silent: Flag.Boolean("silent").pipe(
				Flag.withDefault(false),
				Flag.withDescription(
					"Suppress warning diagnostics; errors and command results are still printed.",
				),
			),
			skipValidation: Flag.Boolean("skip-validation").pipe(
				Flag.withDefault(false),
				Flag.withDescription(
					"Trust a prior validation of these exact sources and skip semantic and resource-reference checks.",
				),
			),
		},
		({ input, silent, skipValidation }) =>
			runBuildCommandFx({
				input,
				silent,
				skipValidation,
			}),
	).pipe(Command.withDescription("Build one optimized portable game directory."));
