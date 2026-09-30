import { Console, Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { stageBundledSerapackFx } from "~/application-build/fx/stageBundledSerapackFx";
import { createSerapackDistributionChannelFn } from "~/serapack-artifact/fn/createSerapackDistributionChannelFn";
import { SerapackReleaseChannelSchema } from "~/serapack-artifact/schema/SerapackReleaseChannelSchema";
import { updateSerapackTrustedRootFx } from "~/serakki-utils/fx/updateSerapackTrustedRootFx";

const StageCommand = Command.make(
	"stage",
	{
		source: Argument.File("source"),
		outputDirectory: Flag.String("output"),
		expectedProvenance: Flag.Literals("expected-provenance", [
			"community",
			"official",
		]),
	},
	({ source, outputDirectory, expectedProvenance }) =>
		Effect.gen(function* () {
			const configuration = yield* Effect.try(() => {
				const issuer = process.env.SERAKKI_RELEASE_ISSUER;
				const workflow = process.env.SERAKKI_RELEASE_IDENTITY;
				return SerapackReleaseChannelSchema.parse(
					issuer === undefined && workflow === undefined
						? null
						: {
								issuer,
								workflow,
							},
				);
			});
			if (expectedProvenance === "official" && configuration === null) {
				return yield* Effect.fail(
					new Error("Official staging requires a configured release channel."),
				);
			}
			const staged = yield* stageBundledSerapackFx({
				source,
				outputDirectory,
				expectedProvenance,
				channel:
					configuration === null
						? null
						: createSerapackDistributionChannelFn(configuration),
			});
			yield* Console.log(`Staged ${staged}.`);
		}),
).pipe(Command.withDescription("Admit one Serapack and replace the selected bundle directory."));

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
