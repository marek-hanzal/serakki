import { Console, Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { SerakkiBuildEnvironmentSchema } from "~/application-build/schema/SerakkiBuildEnvironmentSchema";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";
import { verifyBundledGamesFx } from "~/application-build/fx/verifyBundledGamesFx";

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

const VerifyCommand = Command.make(
	"verify",
	{
		input: Argument.Directory("input"),
	},
	({ input }) =>
		Effect.gen(function* () {
			const build = yield* Effect.try(() =>
				SerakkiBuildEnvironmentSchema.parse({
					SERAKKI_MODE: process.env.SERAKKI_MODE,
				}),
			);
			yield* verifyBundledGamesFx({
				input,
				runtime: build.SERAKKI_MODE,
			});
			yield* Console.log(`Verified bundled games in ${input}.`);
		}),
).pipe(
	Command.withDescription(
		"Verify prepared bundled game identities, runtime and media integrity.",
	),
);

export const GameDirectoryCommand = Command.make("game-directory").pipe(
	Command.withSubcommands([
		StageCommand,
		VerifyCommand,
	]),
	Command.withDescription("Repository game directory staging and verification."),
);
