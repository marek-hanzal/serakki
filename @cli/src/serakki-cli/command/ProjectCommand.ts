import { Console, Effect } from "effect";
import { CliError, Command } from "effect/cli";

import { resolveStudioUserDataPathsFx } from "~cli/serakki-cli/fx/resolveStudioUserDataPathsFx";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { ProjectStampCommand } from "~cli/serakki-cli/command/ProjectStampCommand";
import { ProjectOptimizeCommand } from "~cli/serakki-cli/command/ProjectOptimizeCommand";

const listProjectsFx = Effect.scoped(
	Effect.gen(function* () {
		const paths = yield* resolveStudioUserDataPathsFx();
		const repository = yield* Effect.acquireRelease(
			createFilesystemStudioProjectRepositoryFx({
				catalogPath: paths.catalog,
				projectsRoot: paths.projects,
			}),
			(repository) => repository.closeFx,
		);
		const projects = (yield* repository.listProjectsFx).flatMap((candidate) =>
			candidate.type === "valid"
				? [
						candidate.project,
					]
				: [],
		);
		const entries = projects.map(
			(project) => `Project: ${project.title}\nProject ID: ${project.projectId}`,
		);
		yield* Console.log(
			`=== Projects\n${entries.length === 0 ? "No Studio projects found." : entries.join("\n---\n")}`,
		);
	}),
);

const ProjectListCommand = Command.make("list", {}, () =>
	listProjectsFx.pipe(
		Effect.mapError(
			(cause) =>
				new CliError.UserError({
					cause,
					userMessage:
						cause instanceof Error
							? cause.message
							: "Studio projects could not be listed.",
				}),
		),
	),
).pipe(Command.withDescription("List available Studio projects by title and ID."));

export const ProjectCommand = Command.make("project")
	.pipe(
		Command.withSubcommands([
			ProjectListCommand,
			ProjectStampCommand,
			ProjectOptimizeCommand,
		]),
	)
	.pipe(Command.withDescription("Portable project maintenance and local Studio discovery."));
