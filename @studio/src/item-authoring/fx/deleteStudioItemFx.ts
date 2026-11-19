import { Effect } from "effect";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";

export namespace deleteStudioItemFx {
	export interface Props extends ProjectRepository.DeleteItemProps {
		readonly onDeletedFn: () => Promise<void>;
	}
}

/** Accepted deletion leaves its detail before publication; Refresh may retain navigation ownership. */
export const deleteStudioItemFx = Effect.fn("deleteStudioItemFx")(function* ({
	onDeletedFn,
	...props
}: deleteStudioItemFx.Props) {
	const repository = yield* ProjectRepository;
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"delete-item",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const commit = yield* repository.deleteItemFx(props);
				// Publication survives both route retirement and failed return navigation.
				yield* Effect.tryPromise({
					try: () =>
						admission.isNavigationBlockedFn() ? Promise.resolve() : onDeletedFn(),
					catch: (cause) => cause,
				}).pipe(
					Effect.onExit(() =>
						publishStudioProjectFx(props.projectId, {
							commit,
						}),
					),
				);
				return commit;
			}),
		),
	);
});
