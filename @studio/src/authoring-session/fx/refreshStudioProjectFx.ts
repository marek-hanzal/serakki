import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { syncStudioBoardGameFx } from "~studio/studio-board/fx/syncStudioBoardGameFx";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";

export namespace refreshStudioProjectFx {
	export interface Props {
		readonly isNavigationPendingFn: () => boolean;
		readonly projectId: string;
		readonly allowProjectIdChange?: boolean;
	}
}

const acquireProjectRefreshFx = (isNavigationPendingFn: () => boolean) =>
	Effect.flatMap(ProjectWriteAdmission, (admission) =>
		admission.acquireReplacementFx(isNavigationPendingFn),
	);

/** Hard-replaces the mounted project with its authoritative Studio-folder state. */
export const refreshStudioProjectFx = Effect.fn("refreshStudioProjectFx")(function* ({
	isNavigationPendingFn,
	projectId,
	allowProjectIdChange = true,
}: refreshStudioProjectFx.Props) {
	const refreshProjectFx = Option.getOrUndefined(
		yield* Effect.serviceOption(StudioProjectHost),
	)?.refreshProjectFx;
	if (refreshProjectFx === undefined)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "refresh-project",
				message: "Refreshing project source is unavailable in this Studio.",
			}),
		);
	const before = yield* Atom.get(StudioProjectAtom(projectId));
	let stage = "admission";
	let refreshedRevision: number | undefined;
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.writeApplicationLogFx({
		level: "info",
		message: "Studio refresh started",
		body: JSON.stringify({
			projectId,
			revision: before?.revision,
		}),
	});
	return yield* Effect.acquireUseRelease(
		acquireProjectRefreshFx(isNavigationPendingFn),
		() =>
			Effect.gen(function* () {
				const repository = yield* ProjectRepository;
				const unsavedChanges = yield* StudioUnsavedChanges;
				stage = "await-idle";
				yield* repository.awaitProjectIdleFx(projectId);
				const current = yield* Atom.get(StudioProjectAtom(projectId));
				return yield* Effect.uninterruptible(
					Effect.gen(function* () {
						stage = "release-board";
						yield* releaseCurrentStudioBoardGameFx;
						stage = "read-disk";
						const publication = yield* refreshProjectFx(projectId, {
							allowProjectIdChange,
						}).pipe(
							Effect.tapError(() =>
								current === undefined
									? Effect.void
									: syncStudioBoardGameFx(current).pipe(
											Effect.catchCause((cause) =>
												Option.isSome(readExactCauseFailureFn(cause))
													? Effect.void
													: Effect.failCause(cause),
											),
										),
							),
						);
						const { project: fresh } = publication;
						refreshedRevision = fresh.revision;
						stage = "replace-drafts";
						yield* Effect.sync(() => unsavedChanges.discardAllFn());
						if (fresh.projectId === projectId) {
							stage = "publish-project";
							yield* publishStudioProjectFx(projectId, {
								replacement: fresh,
							});
							stage = "sync-board";
							yield* syncStudioBoardGameFx(fresh);
							stage = "replace-ui";
							yield* Atom.update(
								StudioProjectReplacementEpochAtom(projectId),
								(epoch) => epoch + 1,
							);
						}
						return publication;
					}),
				);
			}),
		(releaseFx) => releaseFx,
	).pipe(
		Effect.tap(({ project: fresh }) =>
			diagnostics.writeApplicationLogFx({
				level: "info",
				message: "Studio refresh completed",
				body: JSON.stringify({
					projectId,
					previousRevision: before?.revision,
					refreshedProjectId: fresh.projectId,
					revision: fresh.revision,
				}),
			}),
		),
		Effect.onError((cause) =>
			diagnostics.writeApplicationLogFx({
				level: "error",
				message: "Studio refresh failed",
				body: formatApplicationDiagnosticTextFn({
					value: {
						projectId,
						previousRevision: before?.revision,
						refreshedRevision,
						stage,
						cause,
					},
				}),
			}),
		),
	);
});
