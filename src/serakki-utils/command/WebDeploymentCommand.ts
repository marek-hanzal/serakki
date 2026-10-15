import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { prepareWebDeploymentFx } from "~/web-deployment/fx/prepareWebDeploymentFx";

export const WebDeploymentCommand = Command.make(
	"web-deployment",
	{
		environment: Flag.Literals("environment", [
			"dev",
			"prod",
		]),
		outputDirectory: Flag.String("output"),
		publicationFile: Flag.String("publication"),
	},
	(props) =>
		prepareWebDeploymentFx(props).pipe(
			Effect.flatMap((output) => Console.log(`Prepared Terraform publication: ${output}`)),
		),
).pipe(
	Command.withDescription(
		"Admit local hosted files and prepare credential-free Terraform publication inputs.",
	),
);
