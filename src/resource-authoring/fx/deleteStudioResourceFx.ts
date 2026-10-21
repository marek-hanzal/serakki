import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { Effect } from "effect";

import { publishStudioProjectFx } from "~/authoring-session/fx/publishStudioProjectFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** Deletes one Studio resource and publishes the canonical project snapshot. */
export const deleteStudioResourceFx = Effect.fn("deleteStudioResourceFx")(function* (props: {
	readonly expectedRevision: number;
	readonly projectId: string;
	readonly resourceUid: string;
	readonly onDeletedFn?: () => Promise<void>;
}) {
	const repository = yield* ProjectRepository;
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"delete-resource",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const { onDeletedFn, ...request } = props;
				const project = yield* repository.deleteResourceFx(request);
				// Depart before publication can unmount detail readers. Refresh owns navigation while draining this command.
				yield* Effect.tryPromise({
					try: () =>
						admission.isNavigationBlockedFn()
							? Promise.resolve()
							: (onDeletedFn?.() ?? Promise.resolve()),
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
