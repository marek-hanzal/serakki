import { Console, Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { SerakkiBuildEnvironmentSchema } from "~/application-build/schema/SerakkiBuildEnvironmentSchema";
import { stageBundledSerapackFx } from "~/application-build/fx/stageBundledSerapackFx";
import { createSerapackDistributionChannelFn } from "~/serapack-artifact/fn/createSerapackDistributionChannelFn";
import { SerapackReleaseChannelInputSchema } from "~/serapack-artifact/schema/SerapackReleaseChannelInputSchema";
import { updateSerapackTrustedRootFx } from "~/serakki-utils/fx/updateSerapackTrustedRootFx";

const StageCommand = Command.make(
	"stage",
	{
		source: Argument.File("source"),
		additional: Flag.File("additional").pipe(Flag.atLeast(0)),
		outputDirectory: Flag.String("output"),
		expectedProvenance: Flag.Literals("expected-provenance", [
			"community",
			"official",
		]),
	},
	({ source, additional, outputDirectory, expectedProvenance }) =>
		Effect.gen(function* () {
			const configuration = yield* Effect.try(() =>
				SerapackReleaseChannelInputSchema.parse({
					issuer: process.env.SERAKKI_RELEASE_ISSUER,
					workflow: process.env.SERAKKI_RELEASE_IDENTITY,
				}),
			);
			if (expectedProvenance === "official" && configuration === null) {
				return yield* Effect.fail(
					new Error("Official staging requires a configured release channel."),
				);
			}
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
				expectedProvenance,
				channel:
					configuration === null
						? null
						: createSerapackDistributionChannelFn(configuration),
			});
			yield* Console.log(`Staged ${staged}.`);
		}),
).pipe(
	Command.withDescription(
		"Admit the default and additional Serapacks and replace the bundle directory.",
	),
);

const UpdateTrustedRootCommand = Command.make(
	"update",
	{
		output: Flag.String("output"),
	},
	({ output }) =>
		updateSerapackTrustedRootFx({
			output,
		}).pipe(Effect.andThen(Console.log(`Updated ${output}.`))),
).pipe(Command.withDescription("Refresh the offline Sigstore trusted-root snapshot through TUF."));

const TrustedRootCommand = Command.make("trusted-root").pipe(
	Command.withSubcommands([
		UpdateTrustedRootCommand,
	]),
);

export const SerapackCommand = Command.make("serapack").pipe(
	Command.withSubcommands([
		StageCommand,
		TrustedRootCommand,
	]),
	Command.withDescription("Repository Serapack staging and trust maintenance."),
);
