import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { SerapackCatalogOwnerAtom } from "~/serapack-catalog/atom/SerapackCatalogOwnerAtom";
import type { EditorBuildMajorUpdateConfirmation } from "~/editor-build/fn/readEditorBuildInstallPlanFn";
import { installBuiltEditorSerapackFx } from "~/editor-build/fx/installBuiltEditorSerapackFx";
import { EditorBuildExport } from "~/editor-build/service/EditorBuildExport";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

interface BuildRequest {
	readonly version: VersionPartsSchema.Type;
}

/** Keeps project Build settlement across routed surfaces and artifact commands at exact identity. */
export const BuildCommandAtoms = RendererRuntime.runSync(
	Effect.map(
		Effect.all([
			EditorBuildRepository,
			EditorBuildExport,
		]),
		([repository, buildExport]) => ({
			build: Atom.family((projectId: string) =>
				Atom.fn((request: BuildRequest) =>
					Effect.gen(function* () {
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
				Atom.fn(
					(
						request: {
							readonly artifact: EditorProjectBuildSchema.Type;
							readonly confirmation?: EditorBuildMajorUpdateConfirmation;
						},
						get,
					) => {
						const { artifact } = request;
						if (artifact.contentHash !== contentHash)
							return Effect.fail(
								new Error("The selected editor build artifact is stale."),
							);
						const catalog = get(SerapackCatalogOwnerAtom);
						if (catalog === undefined)
							return Effect.fail(new Error("Serapack catalog is not configured."));
						return installBuiltEditorSerapackFx({
							...request,
							catalog,
						});
					},
				).pipe(Atom.setIdleTTL(0)),
			),
			save: Atom.family((contentHash: string) =>
				Atom.fn((artifact: EditorProjectBuildSchema.Type) =>
					artifact.contentHash !== contentHash
						? Effect.fail(new Error("The selected editor build artifact is stale."))
						: buildExport.saveArtifactFx(artifact),
				).pipe(Atom.setIdleTTL(0)),
			),
		}),
	),
);
