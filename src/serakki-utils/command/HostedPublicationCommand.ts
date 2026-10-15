import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";

export const HostedPublicationCommand = Command.make(
	"web-publication",
	{
		gameOrigin: Flag.String("game-origin"),
		outputDirectory: Flag.String("output"),
	},
	({ gameOrigin, outputDirectory }) =>
		prepareHostedPublicationFx({
			gameOrigin,
			outputDirectory,
			sources: [
				{
					input: "game/serakki",
					isDefault: true,
				},
				{
					input: "game/serakki-mini",
					isDefault: false,
				},
			],
		}).pipe(
			Effect.flatMap((result) =>
				Console.log(
					`Prepared ${result.games} games and ${result.projects} Editor seeds in ${result.output}.`,
				),
			),
		),
).pipe(
	Command.withDescription("Prepare canonical hosted game metadata and immutable static media."),
);
