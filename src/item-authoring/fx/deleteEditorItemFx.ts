import { Effect } from "effect";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";

export namespace deleteEditorItemFx {
	export interface Props extends ProjectRepository.DeleteItemProps {
		readonly onDeletedFn: () => Promise<void>;
	}
}

/** Accepted deletion leaves its detail before publication; Refresh may retain navigation ownership. */
export const deleteEditorItemFx = Effect.fn("deleteEditorItemFx")(function* ({
	onDeletedFn,
	...props
}: deleteEditorItemFx.Props) {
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
						publishEditorProjectFx(props.projectId, {
							commit,
						}),
					),
				);
				return commit;
			}),
		),
	);
});
