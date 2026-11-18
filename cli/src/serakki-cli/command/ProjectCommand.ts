import { Console, Effect } from "effect";
import { CliError, Command } from "effect/cli";

import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import { createFilesystemStudioProjectRepositoryFx } from "~/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";

const listProjectsFx = Effect.scoped(
	Effect.gen(function* () {
		const paths = yield* resolveSerakkiUserDataPathsFx();
		const repository = yield* Effect.acquireRelease(
			createFilesystemStudioProjectRepositoryFx({
				catalogPath: paths.studio.catalog,
				projectsRoot: paths.studio.projects,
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
		]),
	)
	.pipe(Command.withDescription("Local Studio project discovery commands."));
