import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { basename, isAbsolute, relative } from "node:path";
import { FileSystem, Path } from "effect";
import { Data, Effect, type Semaphore } from "effect";

import type { LoadedProjectState } from "~/project-authoring/type/LoadedProjectState";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { createProjectAutosaveFx } from "~/project-authoring/fx/createProjectAutosaveFx";

import type { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import type { ReadEditorBuildProps } from "~/editor-build/type/ReadEditorBuildProps";
import { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { createArtworkCacheFn } from "~/game-config-resource/fn/createArtworkCacheFn";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";

import { withProjectLockFx } from "~/project-authoring/fx/withProjectLockFx";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";

class EditorProjectBuildOperationError extends Data.TaggedError(
	"EditorProjectBuildOperationError",
)<{
	readonly message: string;
}> {}

const relativeDiagnosticSourceFn = (projectRoot: string, source: string) => {
	if (!isAbsolute(source)) return source;
	const projectRelative = relative(projectRoot, source);
	return projectRelative.startsWith("..") || isAbsolute(projectRelative)
		? basename(source)
		: projectRelative.replaceAll("\\", "/");
};

const relativeDiagnosticProvenanceFn = (
	projectRoot: string,
	candidate: unknown,
	key?: string,
): unknown => {
	if (typeof candidate === "string" && (key === "source" || key === "sources"))
		return relativeDiagnosticSourceFn(projectRoot, candidate);
	if (Array.isArray(candidate))
		return candidate.map((value) => relativeDiagnosticProvenanceFn(projectRoot, value, key));
	if (typeof candidate !== "object" || candidate === null) return candidate;
	return Object.fromEntries(
		Object.entries(candidate).map(([entryKey, value]) => [
			entryKey,
			relativeDiagnosticProvenanceFn(projectRoot, value, entryKey),
		]),
	);
};

const createBuildErrorFn = (
	operation: "build-project" | "read-project-build" | "save-build-version",
	message: string,
	cause?: unknown,
) =>
	cause instanceof ProjectRepositoryError && cause.operation === operation
		? cause
		: new ProjectRepositoryError({
				operation,
				message:
					cause instanceof EditorProjectBuildOperationError ? cause.message : message,
				...(cause instanceof GameValidationError
					? {
							diagnostics: cause.diagnostics,
						}
					: {}),
				cause,
			});

export namespace createBuildOperationsFx {
	export interface Props {
		readonly filesystemWrite: FilesystemWrite;
		readonly operations: Semaphore.Semaphore;
		readonly core: createMemoryProjectRepositoryFx.Repository;
		readonly autosave: createProjectAutosaveFx.Autosave;
		readonly readStateFx: (
			projectId: string,
		) => Effect.Effect<LoadedProjectState, ProjectRepositoryError, never>;
	}
}

/** Publishes the saved source tree and reads an exact artifact by revision and hash. */
export const createBuildOperationsFx = Effect.fn("createBuildOperationsFx")(function* ({
	filesystemWrite,
	operations,
	readStateFx,
	core,
	autosave,
}: createBuildOperationsFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	// Native publication identity includes same-marker Refresh. Descriptors never become source truth.
	const builtProjects = new WeakMap<ProjectPayloadSchema.Type, EditorProjectBuildSchema.Type>();
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
		);
	const saveBuildVersionFx: EditorBuildRepository.Service["saveBuildVersionFx"] = ({
		projectId,
		version,
	}) =>
		operations.withPermits(1)(
			core
				.saveBuildVersionFx({
					projectId,
					version,
				})
				.pipe(
					Effect.map((project) => VersionPartsSchema.parse(project.version)),
					Effect.mapError((cause) =>
						createBuildErrorFn(
							"save-build-version",
							`Build version for Editor project ${projectId} could not be saved.`,
							cause,
						),
					),
				),
		);

	const buildProjectFx: EditorBuildRepository.Service["buildProjectFx"] = ({
		projectId,
		reuseCurrent,
	}) =>
		operations
			.withPermits(1)(
				Effect.gen(function* () {
					yield* autosave.awaitIdleFx;
					const state = yield* readStateFx(projectId);
					const previousBuild = builtProjects.get(state.project);
					if (reuseCurrent && previousBuild !== undefined)
						return structuredClone(previousBuild);
					builtProjects.delete(state.project);
					yield* autosave.enqueueFx(state, projectId);
					yield* autosave.awaitIdleFx;
					const build = yield* providePlatformFx(
						Effect.gen(function* () {
							const visualCache = createArtworkCacheFn(state.paths.root);
							return yield* buildGameDirectoryFx({
								input: state.paths.root,
								visualCache,
							}).pipe(
								Effect.mapError((cause) =>
									cause instanceof GameValidationError
										? new GameValidationError({
												diagnostics: GameDiagnosticsSchema.parse(
													cause.diagnostics.map((diagnostic) =>
														relativeDiagnosticProvenanceFn(
															state.paths.root,
															diagnostic,
														),
													),
												),
											})
										: cause,
								),
							);
						}),
					);
					if (build.packageId !== projectId)
						return yield* Effect.fail(
							new EditorProjectBuildOperationError({
								message: `The built package identity ${build.packageId} does not match Editor project ${projectId}.`,
							}),
						);
					const artifact = EditorProjectBuildSchema.parse({
						projectId,
						revision: build.projectRevision,
						contentHash: build.contentHash,
						version: build.version,
						size: build.bytes,
						diagnostics: GameDiagnosticsSchema.parse(
							build.diagnostics.map((diagnostic) =>
								relativeDiagnosticProvenanceFn(state.paths.root, diagnostic),
							),
						),
					});
					builtProjects.set(state.project, structuredClone(artifact));
					return artifact;
				}),
			)
			.pipe(
				Effect.mapError((cause) =>
					createBuildErrorFn(
						"build-project",
						`Editor project ${projectId} could not be built.`,
						cause,
					),
				),
			);

	const withProjectBuildPathFx = <Value, Failure>(
		{ contentHash, expectedRevision, projectId, requireCurrentProject }: ReadEditorBuildProps,
		useFx: (path: string) => Effect.Effect<Value, Failure, never>,
	) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				yield* autosave.awaitIdleFx;
				const state = yield* readStateFx(projectId);
				return yield* withProjectLockFx(
					filesystemWrite,
					state.paths.root,
					Effect.gen(function* () {
						const currentBuild = builtProjects.get(state.project);
						if (
							requireCurrentProject &&
							(currentBuild?.contentHash !== contentHash ||
								currentBuild.revision !== expectedRevision)
						)
							return yield* Effect.fail(
								new Error(
									"The selected Editor build no longer matches the current project. Build again.",
								),
							);
						const build = state.paths.build;
						if (!(yield* fileSystem.exists(build)))
							return yield* Effect.fail(new Error("No Editor project build exists."));
						const directoryPath = build;
						const layout = yield* providePlatformFx(
							readGameDirectoryFx({
								input: directoryPath,
							}),
						);
						if (
							(yield* providePlatformFx(hashGameDirectoryFx(directoryPath))) !==
								contentHash ||
							layout.projectRevision !== expectedRevision
						)
							return yield* Effect.fail(
								new Error(
									"The current Editor build does not match the requested artifact.",
								),
							);
						return yield* useFx(directoryPath);
					}),
				);
			}).pipe(
				Effect.mapError((cause) =>
					createBuildErrorFn(
						"read-project-build",
						`Editor project ${projectId} build could not be read.`,
						cause,
					),
				),
			),
		);

	return {
		saveBuildVersionFx,
		buildProjectFx,
		withProjectBuildPathFx,
	};
});
