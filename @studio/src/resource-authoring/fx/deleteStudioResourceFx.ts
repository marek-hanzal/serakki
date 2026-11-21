import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { Effect } from "effect";

import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** Deletes one Studio resource and publishes the canonical project snapshot. */
export const deleteStudioResourceFx = Effect.fn("deleteStudioResourceFx")(function* (
	props: Omit<ProjectRepository.DeleteResourcesProps, "resourceUids"> & {
		readonly resourceUid: number;
		readonly onDeletedFn: () => Promise<void>;
	},
) {
	const repository = yield* ProjectRepository;
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"delete-resource",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const { onDeletedFn, resourceUid, ...request } = props;
				const project = yield* repository.deleteResourcesFx({
					...request,
					resourceUids: [
						resourceUid,
					],
				});
				// Depart before publication can unmount detail readers. Refresh owns navigation while draining this command.
				yield* Effect.tryPromise({
					try: () =>
						admission.isNavigationBlockedFn() ? Promise.resolve() : onDeletedFn(),
					catch: (cause) => cause,
				}).pipe(
					Effect.onExit(() =>
						publishStudioProjectFx(props.projectId, {
							project,
						}),
					),
				);
				return project;
			}),
		),
	);
});
