import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";

export const HostedPublicationCommand = Command.make(
	"web-publication",
	{
		publicOrigin: Flag.String("public-origin"),
		premiumOrigin: Flag.String("premium-origin"),
		communityOrigin: Flag.String("community-origin"),
		outputDirectory: Flag.String("output"),
	},
	({ publicOrigin, premiumOrigin, communityOrigin, outputDirectory }) =>
		prepareHostedPublicationFx({
			origins: {
				public: publicOrigin,
				premium: premiumOrigin,
				community: communityOrigin,
			},
			outputDirectory,
			sources: [
				{
					input: "game/serakki",
					channel: "premium",
					isDefault: true,
				},
				{
					input: "game/serakki-mini",
					channel: "public",
					isDefault: false,
				},
			],
		}).pipe(
			Effect.flatMap((result) =>
				Console.log(`Prepared ${result.games} completed game packs in ${result.output}.`),
			),
		),
).pipe(
	Command.withDescription("Prepare canonical hosted game metadata and immutable static media."),
);
