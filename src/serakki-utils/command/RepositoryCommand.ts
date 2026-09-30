import { Option } from "effect";
import { Command, Flag } from "effect/cli";

import { generateRepositoryRoutesFx } from "~/serakki-utils/fx/generateRepositoryRoutesFx";
import { writeRepositoryVersionFx } from "~/serakki-utils/fx/writeRepositoryVersionFx";

const RoutesCommand = Command.make(
	"routes",
	{
		repository: Flag.Directory("repository"),
	},
	({ repository }) =>
		generateRepositoryRoutesFx({
			repository,
		}),
).pipe(Command.withDescription("Generate the repository renderer route tree."));

const VersionCommand = Command.make(
	"version",
	{
		repository: Flag.Directory("repository"),
		project: Flag.optional(Flag.File("project")),
	},
	({ repository, project }) =>
		writeRepositoryVersionFx({
			repository,
			project: Option.getOrUndefined(project),
		}),
).pipe(
	Command.withDescription("Verify npm version consistency and stamp an optional game project."),
);

export const RepositoryCommand = Command.make("repository").pipe(
	Command.withSubcommands([
		RoutesCommand,
		VersionCommand,
	]),
	Command.withDescription("Repository route generation and version maintenance."),
);
