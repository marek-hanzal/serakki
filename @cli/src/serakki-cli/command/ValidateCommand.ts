import { Command, Flag } from "effect/cli";
import { Console, Effect, FileSystem, Path } from "effect";

import { compileGameDirectoryFx } from "~studio/game-config-compiler/fx/compileGameDirectoryFx";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { printGameDiagnosticsForCliFx } from "~cli/serakki-cli/fx/printGameDiagnosticsForCliFx";

export namespace ValidateCommand {
	export interface Props {
		input: string;
	}
}

const runValidateUnlockedFx = Effect.fn("runValidateCommandFx.unlocked")(function* ({
	input,
	silent,
}: ValidateCommand.Props & {
	readonly silent: boolean;
}) {
	const result = yield* compileGameDirectoryFx({
		input,
	});
	yield* printGameDiagnosticsForCliFx({
		diagnostics: result.diagnostics,
		silent,
	});
	yield* assertGameConfigValidFx(result);
	yield* Console.log(`Validated ${input}.`);
});

const runValidateCommandFx = Effect.fn("runValidateCommandFx")(function* (
	props: ValidateCommand.Props & {
		readonly silent: boolean;
	},
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const root = yield* fileSystem.realPath(path.resolve(props.input));
	return yield* filesystemWrite.withLockFx(
		path.join(root, "studio.lock"),
		runValidateUnlockedFx(props),
	);
});

/** CLI command that runs the production completed-game compiler and validators. */
export const ValidateCommand = ({ input }: ValidateCommand.Props) =>
	Command.make(
		"validate",
		{
			input: Flag.Directory("project").pipe(
				Flag.withDefault(input),
				Flag.withDescription("Portable project directory to validate."),
			),
			silent: Flag.Boolean("silent").pipe(
				Flag.withDefault(false),
				Flag.withDescription(
					"Suppress warning diagnostics; errors and command results are still printed.",
				),
			),
		},
		({ input, silent }) =>
			runValidateCommandFx({
				input,
				silent,
			}),
	).pipe(
		Command.withDescription(
			"Compile and validate one portable game-project directory without packing it.",
		),
	);
