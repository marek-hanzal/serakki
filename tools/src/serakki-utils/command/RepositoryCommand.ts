import { Command, Flag } from "effect/cli";

import { stampRepositoryProjectsFx } from "~tools/serakki-utils/fx/stampRepositoryProjectsFx";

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
		StampProjectsCommand,
	]),
	Command.withDescription("Repository version maintenance."),
);
