import { Cause, Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** An accepted batch keeps its source copies if optimization fails; writes stay on the admitted fiber. */
export const optimizeImportedVisualsFx = Effect.fn("optimizeImportedVisualsFx")(function* ({
	project,
	resourceUids,
	optimizeFx,
	readProjectFx,
}: {
	readonly project: ProjectPayloadSchema.Type;
	readonly resourceUids: readonly number[];
	readonly optimizeFx: ProjectRepository.Service["optimizeResourceFx"];
	readonly readProjectFx: ProjectRepository.Service["readProjectFx"];
}) {
	if (optimizeFx === undefined) return project;
	for (const resource of project.resources) {
		if (
			!resourceUids.includes(resource.uid) ||
			(resource.type !== "artwork" && resource.type !== "image")
		)
			continue;
		yield* optimizeFx({
			projectId: project.projectId,
			resourceUid: resource.uid,
			expectedVersion: resource.version,
		}).pipe(
			Effect.catchCause((cause) => {
				const failure = readExactCauseFailureFn(cause);
				if (Option.isNone(failure))
					return Cause.hasFails(cause) ? Effect.die(cause) : Effect.failCause(cause);
				return Effect.logWarning(
					`Image optimization failed; source and pack copy remain available: ${failure.value.message}`,
				);
			}),
		);
	}
	return (yield* readProjectFx(project.projectId)) ?? project;
});
