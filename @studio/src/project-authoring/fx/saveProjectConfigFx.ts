import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { StudioProjectRenameAtom } from "~studio/authoring-session/atom/StudioProjectRenameAtom";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace saveProjectConfigFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly expectedRevision: number;
		readonly projectId: string;
		/** Runs after admitted persistence, before publication; failure cannot roll back the commit. */
		readonly onCommittedFn?: () => Promise<void>;
	}
}

/**
 * Atomically replaces one complete canonical project config and publishes its revision. The
 * repository pins `expectedRevision` and admits references under its own lock.
 */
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
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"replace-config",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const commit = yield* repository.replaceConfigFx({
					config,
					expectedRevision,
					projectId,
				});
				if (commit.projectId !== projectId) {
					const renames = yield* Atom.get(StudioProjectRenameAtom);
					yield* Atom.set(
						StudioProjectRenameAtom,
						new Map(renames).set(projectId, commit.projectId),
					);
				}
				// A changed meta.id publishes under its new identity; the old route retires on navigation.
				const publicationFx = publishStudioProjectFx(commit.projectId, {
					commit,
				});
				// Deletion leaves its canonical detail before publication can retire that reader.
				yield* onCommittedFn === undefined
					? publicationFx
					: Effect.promise(() =>
							admission.isNavigationBlockedFn() ? Promise.resolve() : onCommittedFn(),
						).pipe(Effect.onExit(() => publicationFx));
				return config;
			}),
		),
	);
});
