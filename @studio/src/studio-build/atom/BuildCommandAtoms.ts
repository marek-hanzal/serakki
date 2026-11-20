import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";
import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";

import * as Atom from "effect/reactivity/Atom";

interface BuildRequest {
	readonly version: VersionPartsSchema.Type;
}

/**
 * Keeps project Build settlement across routed surfaces and artifact commands at exact identity.
 *
 * One Build per project holds one write admission through version save, source publication and
 * compilation; Refresh drains that whole intent. Valid version settings are saved first without
 * changing authoring revision or Board and persist on failure. Build compiles the exact flushed
 * source into `build/` incrementally (Notes and authoring-only fields excluded), copies visual
 * pack bodies without image processing or original fallback, removes stale files and has no
 * rollback. A Build descriptor is reusable only for the exact accepted Project object;
 * same-revision Refresh invalidates it and a failed Build retires it. Presentation is pinned to
 * its starting renderer revision and replacement generation; Reset clears only the settled
 * renderer result and refuses during an admitted Build or Save as.
 */
export const BuildCommandAtoms = {
	build: Atom.family((projectId: string) =>
		RendererCommandRuntime.fn((request: BuildRequest) =>
			Effect.gen(function* () {
				const repository = Option.getOrUndefined(
					yield* Effect.serviceOption(StudioBuildRepository),
				);
				if (repository === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "build-project",
							message: "Build is unavailable in this Studio.",
						}),
					);
				const admission = yield* ProjectWriteAdmission;
				// Refresh drains this whole intent, including source publication between the two native writes.
				return yield* admission.admitWriteFx(
					"build-project",
					Effect.gen(function* () {
						const mountedReplacementEpoch = yield* Atom.get(
							StudioProjectReplacementEpochAtom(projectId),
						);
						// Accepted output settings survive failed compilation; reread their canonical publication.
						const project = yield* repository
							.saveBuildVersionFx({
								projectId,
								version: request.version,
							})
							.pipe(
								Effect.andThen(readStudioProjectSourceFx(projectId)),
								Effect.uninterruptible,
							);
						const artifact = yield* repository.buildProjectFx({
							projectId,
						});
						return {
							artifact,
							mountedRevision: project.revision,
							mountedVersion: formatVersionFn(project.version),
							mountedReplacementEpoch,
						};
					}),
				);
			}),
		).pipe(Atom.keepAlive),
	),
};
