import { createFileRoute } from "@tanstack/react-router";
import { Effect, Exit } from "effect";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { YourGames } from "~/game-selector/ui/YourGames";

export const Route = createFileRoute("/desktop/_launcher/games")({
	loader: ({ abortController, context }) =>
		context.rendererRuntime.runPromise(
			Effect.exit(
				SerakkiBuild.SERAKKI_MODE === "mini"
					? Effect.succeed<ReadonlyArray<ProjectCandidateSchema.Type>>([])
					: Effect.flatMap(ProjectRepository, (repository) => repository.listProjectsFx),
			),
			{
				signal: abortController.signal,
			},
		),
	component: () => {
		const projectCatalog = Route.useLoaderData();
		return (
			<YourGames
				projects={Exit.isSuccess(projectCatalog) ? projectCatalog.value : []}
				projectCatalogError={
					Exit.isFailure(projectCatalog) ? projectCatalog.cause : undefined
				}
			/>
		);
	},
});
