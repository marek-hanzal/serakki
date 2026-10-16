import { Command, Flag } from "effect/cli";

import { generateRepositoryRoutesFx } from "~/serakki-utils/fx/generateRepositoryRoutesFx";
import { stampRepositoryProjectsFx } from "~/serakki-utils/fx/stampRepositoryProjectsFx";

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

const StampProjectsCommand = Command.make(
	"stamp-projects",
	{
		repository: Flag.Directory("repository"),
		project: Flag.File("project").pipe(Flag.atLeast(0)),
	},
	({ repository, project }) =>
		stampRepositoryProjectsFx({
			repository,
			projects: project,
		}),
).pipe(Command.withDescription("Verify npm version consistency and stamp selected game projects."));

export const RepositoryCommand = Command.make("repository").pipe(
	Command.withSubcommands([
		RoutesCommand,
		StampProjectsCommand,
	]),
	Command.withDescription("Repository route generation and version maintenance."),
);
