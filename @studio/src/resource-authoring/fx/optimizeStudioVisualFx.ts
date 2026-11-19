import { Effect } from "effect";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";

/** Accepted optimization settles through the repository before publishing its canonical snapshot. */
export const optimizeStudioVisualFx = Effect.fn("optimizeStudioVisualFx")(function* (
	props: ProjectRepository.OptimizeResourceProps,
) {
	const repository = yield* ProjectRepository;
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"optimize-resource",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const project = yield* repository.optimizeResourceFx?.(props) ??
					Effect.fail(
						new ProjectRepositoryError({
							operation: "optimize-resource",
							message: "Image optimization is unavailable in this Studio.",
						}),
					);
				yield* publishStudioProjectFx(props.projectId, {
					project,
				});
				return project;
			}),
		),
	);
});
