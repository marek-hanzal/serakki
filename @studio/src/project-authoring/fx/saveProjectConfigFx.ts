import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { Effect } from "effect";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareProjectConfigFn } from "~studio/project-authoring/fn/prepareProjectConfigFn";

export namespace saveProjectConfigFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly expectedRevision: number;
		readonly projectId: string;
		/** Runs after admitted persistence, before publication; failure cannot roll back the commit. */
		readonly onCommittedFn?: () => Promise<void>;
	}
}

/** Atomically replaces one complete canonical project config and publishes its revision. */
export const saveProjectConfigFx = Effect.fn("saveStudioProjectConfigFx")(function* ({
	config: candidate,
	expectedRevision,
	projectId,
	onCommittedFn,
}: saveProjectConfigFx.Props) {
	const config = yield* Effect.try({
		try: () => GameConfigSchema.parse(candidate),
		catch: (cause) =>
			new ProjectOperationError({
				reason: "invalid-config",
				message: "The project configuration is invalid.",
				cause,
			}),
	});
	const repository = yield* ProjectRepository;
	const project = yield* repository.readProjectFx(projectId);
	if (project === null)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: `Project ${projectId} does not exist.`,
			}),
		);
	if (project.revision !== expectedRevision)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "replace-config",
				reason: "revision-conflict",
				message: `Studio project ${projectId} changed from revision ${expectedRevision} to ${project.revision} before this write could commit.`,
			}),
		);
	const prepared = prepareProjectConfigFn({
		candidate: config,
		project,
	});
	if (prepared.issues.length > 0)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: `Project configuration was not saved: ${prepared.issueSummary}`,
			}),
		);
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"replace-config",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const commit = yield* repository.replaceConfigFx({
					config: prepared.config,
					expectedRevision,
					projectId,
				});
				const publicationFx = publishStudioProjectFx(projectId, {
					commit,
				});
				// Deletion leaves its canonical detail before publication can retire that reader.
				yield* onCommittedFn === undefined
					? publicationFx
					: Effect.promise(() =>
							admission.isNavigationBlockedFn() ? Promise.resolve() : onCommittedFn(),
						).pipe(Effect.onExit(() => publicationFx));
				return prepared.config;
			}),
		),
	);
});
