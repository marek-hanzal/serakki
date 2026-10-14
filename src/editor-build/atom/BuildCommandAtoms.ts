import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { EditorBuildMajorUpdateConfirmation } from "~/editor-build/fn/readEditorBuildInstallPlanFn";
import { installBuiltEditorGameDirectoryFx } from "~/editor-build/fx/installBuiltEditorGameDirectoryFx";
import { EditorBuildExport } from "~/editor-build/service/EditorBuildExport";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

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
				// Remember output metadata even if compilation later fails, without publishing a Board revision.
				const mounted = yield* Effect.uninterruptible(
					Effect.gen(function* () {
						const version = yield* repository.saveBuildVersionFx({
							projectId,
							version: request.version,
						});
						const projectAtom = EditorProjectAtom(projectId);
						const project = yield* Atom.get(projectAtom);
						if (project !== undefined)
							yield* Atom.set(projectAtom, {
								project: {
									...project,
									version,
								},
							});
						return {
							mountedRevision: project?.revision,
							mountedReplacementEpoch: yield* Atom.get(
								EditorProjectReplacementEpochAtom(projectId),
							),
						};
					}),
				);
				const artifact = yield* repository.buildProjectFx({
					projectId,
				});
				return {
					artifact,
					...mounted,
				};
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
