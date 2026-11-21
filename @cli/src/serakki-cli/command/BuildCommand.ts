import { Command, Flag } from "effect/cli";
import { Console, Effect } from "effect";

import { buildGameDirectoryFx } from "~studio/game-build/fx/buildGameDirectoryFx";
import { printGameDiagnosticsForCliFx } from "~cli/serakki-cli/fx/printGameDiagnosticsForCliFx";
import { GameValidationError } from "~studio/game-config-diagnostic/error/GameValidationError";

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
 * Builds selected portable projects in argument order.
 */
export const BuildCommand = ({ input }: { readonly input: string }) =>
	Command.make(
		"build",
		{
			projects: Flag.Directory("project").pipe(
				Flag.atLeast(0),
				Flag.withDescription(
					"Portable project directory to build; repeat for multiple projects.",
				),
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
		({ projects, silent, skipValidation }) =>
			Effect.forEach(
				projects.length === 0
					? [
							input,
						]
					: projects,
				(input) =>
					runBuildCommandFx({
						input,
						silent,
						skipValidation,
					}),
			),
	).pipe(Command.withDescription("Build optimized portable game directories."));
