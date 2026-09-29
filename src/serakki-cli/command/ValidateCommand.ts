import { Argument, Command, Flag } from "effect/cli";
import { Console, Effect, FileSystem, Path } from "effect";

import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { printGameDiagnosticsForCliFx } from "~/serakki-cli/fx/printGameDiagnosticsForCliFx";
import { prepareSerapackPayloadFx } from "~/serapack-artifact/fx/prepareSerapackPayloadFx";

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
	const config = yield* assertGameConfigValidFx(result);
	const identity = result.projectIdentity;
	if (identity === undefined)
		return yield* Effect.fail(new Error("Validated game has no project identity."));
	yield* Effect.scoped(
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const temporary = yield* fileSystem.makeTempDirectoryScoped();
			yield* prepareSerapackPayloadFx({
				input,
				temporary,
				config,
				resources: result.resources,
				version: identity.version,
			});
		}),
	);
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
		path.join(root, "editor.lock"),
		runValidateUnlockedFx(props),
	);
});

/** CLI command that runs the production completed-game compiler and validators. */
export const ValidateCommand = ({ input }: ValidateCommand.Props) =>
	Command.make(
		"validate",
		{
			input: Argument.Directory("input").pipe(Argument.withDefault(input)),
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
