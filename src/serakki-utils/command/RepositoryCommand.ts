import { Option } from "effect";
import { Command, Flag } from "effect/cli";

import { generateRepositoryRoutesFx } from "~/serakki-utils/fx/generateRepositoryRoutesFx";
import { stampRepositoryProjectsFx } from "~/serakki-utils/fx/stampRepositoryProjectsFx";
import { runEngineBenchmarkFx } from "~/serakki-utils/fx/runEngineBenchmarkFx";
import { writeRepositoryUsageReportFx } from "~/serakki-utils/fx/writeRepositoryUsageReportFx";

const DeadCodeCommand = Command.make(
	"dead-code",
	{
		repository: Flag.Directory("repository"),
		scope: Flag.optional(Flag.String("scope")),
	},
	({ repository, scope }) =>
		writeRepositoryUsageReportFx({
			repository,
			scope: Option.getOrUndefined(scope),
		}),
).pipe(Command.withDescription("Write the advisory TypeScript dead code report."));

const BenchmarkCommand = Command.make(
	"engine-benchmark",
	{
		repository: Flag.Directory("repository"),
	},
	runEngineBenchmarkFx,
).pipe(
	Command.withDescription(
		"Run the fixed engine benchmark matrix and replace benchmark/engine.md.",
	),
);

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
		BenchmarkCommand,
		DeadCodeCommand,
	]),
	Command.withDescription("Repository analysis and maintenance."),
);
