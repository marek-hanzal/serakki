import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { EditorBuildMajorUpdateConfirmation } from "~/editor-build/type/EditorBuildMajorUpdateConfirmation";
import { installBuiltEditorGameDirectoryFx } from "~/editor-build/fx/installBuiltEditorGameDirectoryFx";
import { EditorBuildExport } from "~/editor-build/service/EditorBuildExport";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";

import * as Atom from "effect/reactivity/Atom";

interface BuildRequest {
	readonly version: VersionPartsSchema.Type;
}

/** Keeps project Build settlement across routed surfaces and artifact commands at exact identity. */
export const BuildCommandAtoms = {
	build: Atom.family((projectId: string) =>
		RendererCommandRuntime.fn((request: BuildRequest) =>
			Effect.gen(function* () {
				const repository = Option.getOrUndefined(
					yield* Effect.serviceOption(EditorBuildRepository),
				);
				if (repository === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "build-project",
							message: "Build is unavailable in this Editor.",
						}),
					);
				const admission = yield* ProjectWriteAdmission;
				// Refresh drains this whole intent, including source publication between the two native writes.
				return yield* admission.admitWriteFx(
					"build-project",
					Effect.gen(function* () {
						const mountedReplacementEpoch = yield* Atom.get(
							EditorProjectReplacementEpochAtom(projectId),
						);
						// Accepted output settings survive failed compilation; reread their canonical publication.
						const project = yield* repository
							.saveBuildVersionFx({
								projectId,
								version: request.version,
							})
							.pipe(
								Effect.andThen(readEditorProjectSourceFx(projectId)),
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
	install: Atom.family((contentHash: string) =>
		RendererCommandRuntime.fn(
			(request: {
				readonly artifact: EditorProjectBuildSchema.Type;
				readonly confirmation?: EditorBuildMajorUpdateConfirmation;
			}) => {
				const { artifact } = request;
				if (artifact.contentHash !== contentHash)
					return Effect.fail(new Error("The selected editor build artifact is stale."));
				return Effect.gen(function* () {
					const catalog = yield* GameDirectoryCatalog;
					return yield* installBuiltEditorGameDirectoryFx({
						...request,
						catalog,
					});
				});
			},
		).pipe(Atom.setIdleTTL(0)),
	),
	save: Atom.family((contentHash: string) =>
		RendererCommandRuntime.fn((artifact: EditorProjectBuildSchema.Type) =>
			Effect.gen(function* () {
				if (artifact.contentHash !== contentHash)
					return yield* Effect.fail(
						new Error("The selected editor build artifact is stale."),
					);
				const buildExport = Option.getOrUndefined(
					yield* Effect.serviceOption(EditorBuildExport),
				);
				if (buildExport === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "save-project-build",
							message: "Build export is unavailable in this Editor.",
						}),
					);
				return yield* buildExport.saveArtifactFx(artifact);
			}),
		).pipe(Atom.setIdleTTL(0)),
	),
};
