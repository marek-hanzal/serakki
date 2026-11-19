import { Effect, Fiber } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectCatalogRemovalIntentsAtom } from "~studio/project-authoring/atom/ProjectCatalogRemovalIntentsAtom";
import { ProjectCatalogReadRequestAtom } from "~studio/project-authoring/atom/ProjectCatalogReadRequestAtom";
export namespace ProjectCatalogReadAtom {
	export interface Snapshot {
		readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
		readonly acknowledgedRemovals: object;
	}
}

export const ProjectCatalogReadAtom = RendererCommandRuntime.atom((get) => {
	get(ProjectCatalogReadRequestAtom);
	const removals = get.once(ProjectCatalogRemovalIntentsAtom);
	return Effect.gen(function* () {
		const projects = yield* Effect.flatMap(
			ProjectRepository,
			(repository) => repository.listProjectsFx,
		);
		return {
			projects,
			acknowledgedRemovals: removals.identity,
		} satisfies ProjectCatalogReadAtom.Snapshot;
	}).pipe(
		Effect.onExit(() => Effect.yieldNow),
		// The child owns its yield; a synchronous registry read cannot flush admission away.
		Effect.forkChild({
			startImmediately: true,
		}),
		Effect.flatMap(Fiber.join),
	);
}).pipe(Atom.keepAlive);
