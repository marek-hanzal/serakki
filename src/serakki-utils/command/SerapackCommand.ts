import { Console, Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { SerakkiBuildEnvironmentSchema } from "~/application-build/schema/SerakkiBuildEnvironmentSchema";
import { stageBundledSerapackFx } from "~/application-build/fx/stageBundledSerapackFx";

const StageCommand = Command.make(
	"stage",
	{
		source: Argument.File("source"),
		additional: Flag.File("additional").pipe(Flag.atLeast(0)),
		outputDirectory: Flag.String("output"),
	},
	({ source, additional, outputDirectory }) =>
		Effect.gen(function* () {
			const build = yield* Effect.try(() =>
				SerakkiBuildEnvironmentSchema.parse({
					SERAKKI_MODE: process.env.SERAKKI_MODE,
				}),
			);
			const staged = yield* stageBundledSerapackFx({
				runtime: build.SERAKKI_MODE,
				source,
				additional,
				outputDirectory,
			});
			yield* Console.log(`Staged ${staged}.`);
		}),
).pipe(
	Command.withDescription(
		"Admit the default and additional Serapacks and replace the bundle directory.",
	),
);

export const SerapackCommand = Command.make("serapack").pipe(
	Command.withSubcommands([
		StageCommand,
	]),
	Command.withDescription("Repository Serapack staging."),
);
