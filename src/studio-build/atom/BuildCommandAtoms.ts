import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import { StudioProjectReplacementEpochAtom } from "~/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { StudioBuildMajorUpdateConfirmation } from "~/studio-build/type/StudioBuildMajorUpdateConfirmation";
import { installBuiltStudioGameDirectoryFx } from "~/studio-build/fx/installBuiltStudioGameDirectoryFx";
import { StudioBuildExport } from "~/studio-build/service/StudioBuildExport";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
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
	install: Atom.family((contentHash: string) =>
		RendererCommandRuntime.fn(
			(request: {
				readonly artifact: StudioProjectBuildSchema.Type;
				readonly confirmation?: StudioBuildMajorUpdateConfirmation;
			}) => {
				const { artifact } = request;
				if (artifact.contentHash !== contentHash)
					return Effect.fail(new Error("The selected Studio build artifact is stale."));
				return Effect.gen(function* () {
					const catalog = yield* GameDirectoryCatalog;
					return yield* installBuiltStudioGameDirectoryFx({
						...request,
						catalog,
					});
				});
			},
		).pipe(Atom.setIdleTTL(0)),
	),
	save: Atom.family((contentHash: string) =>
		RendererCommandRuntime.fn((artifact: StudioProjectBuildSchema.Type) =>
			Effect.gen(function* () {
				if (artifact.contentHash !== contentHash)
					return yield* Effect.fail(
						new Error("The selected Studio build artifact is stale."),
					);
				const buildExport = Option.getOrUndefined(
					yield* Effect.serviceOption(StudioBuildExport),
				);
				if (buildExport === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "save-project-build",
							message: "Build export is unavailable in this Studio.",
						}),
					);
				return yield* buildExport.saveArtifactFx(artifact);
			}),
		).pipe(Atom.setIdleTTL(0)),
	),
};
