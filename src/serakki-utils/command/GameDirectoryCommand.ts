import { Console, Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { SerakkiBuildEnvironmentSchema } from "~/application-build/schema/SerakkiBuildEnvironmentSchema";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";

const StageCommand = Command.make(
	"stage",
	{
		source: Argument.Directory("source"),
		additional: Flag.Directory("additional").pipe(Flag.atLeast(0)),
		outputDirectory: Flag.String("output"),
	},
	({ source, additional, outputDirectory }) =>
		Effect.gen(function* () {
			const build = yield* Effect.try(() =>
				SerakkiBuildEnvironmentSchema.parse({
					SERAKKI_MODE: process.env.SERAKKI_MODE,
				}),
			);
			const staged = yield* stageBundledGamesFx({
				runtime: build.SERAKKI_MODE,
				source,
				additional,
				outputDirectory,
			});
			yield* Console.log(`Staged ${staged}.`);
		}),
).pipe(
	Command.withDescription(
		"Admit the default and additional game directories and replace the bundle directory.",
	),
);

export const GameDirectoryCommand = Command.make("game-directory").pipe(
	Command.withSubcommands([
		StageCommand,
	]),
	Command.withDescription("Repository game directory staging."),
);
