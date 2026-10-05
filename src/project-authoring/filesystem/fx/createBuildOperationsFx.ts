import { basename, isAbsolute, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { FileSystem, Path } from "effect";
import { Data, Effect, type Semaphore } from "effect";

import type { ProjectState } from "../ProjectState";
import type { Project } from "~/project-authoring/type/Project";
import type { EditorBuildRepositoryService } from "~/editor-build/service/EditorBuildRepository";
import type { ReadEditorBuildProps } from "~/editor-build/service/EditorBuildRepository";
import { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import { createSerapackVisualCacheFx } from "~/game-config-resource/fx/createSerapackVisualCacheFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readSerapackArtifactNameFn } from "~/serapack-artifact/fn/readSerapackArtifactNameFn";
import { withProjectLockFx } from "./withProjectLockFx";
import { ensureProjectGitignoreFx } from "./ensureProjectGitignoreFx";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { GameFileSchema } from "~/game-config-source/schema/GameFileSchema";
import { writeProjectFileSetFx } from "./writeProjectFileSetFx";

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
		readonly states: Map<string, ProjectState>;
		readonly readStateFx: (
			projectId: string,
		) => Effect.Effect<ProjectState, ProjectRepositoryError, never>;
	}
}

/** Publishes the saved source tree and reads an exact artifact by revision and hash. */
export const createBuildOperationsFx = Effect.fn("createBuildOperationsFx")(function* ({
	filesystemWrite,
	operations,
	readStateFx,
	states,
}: createBuildOperationsFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	// Native publication identity includes same-marker Refresh. Descriptors never become source truth.
	const builtProjects = new WeakMap<Project, EditorProjectBuildSchema.Type>();
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
		);
	const saveBuildVersionFx: EditorBuildRepositoryService["saveBuildVersionFx"] = ({
		projectId,
		version: candidateVersion,
	}) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const version = yield* Effect.try(() => VersionPartsSchema.parse(candidateVersion));
				const state = yield* readStateFx(projectId);
				return yield* providePlatformFx(
					withProjectLockFx(
						filesystemWrite,
						state.paths.root,
						Effect.gen(function* () {
							const source = yield* fileSystem.readFileString(state.paths.gameFile);
							const game = yield* Effect.try(() =>
								GameFileSchema.parse(JSON.parse(source)),
							);
							if (isDeepStrictEqual(version, game.version)) {
								if (!isDeepStrictEqual(version, state.project.version))
									states.set(projectId, {
										...state,
										project: {
											...state.project,
											version,
										},
									});
								return VersionPartsSchema.parse(version);
							}
							// Version metadata and its in-memory projection settle together without a gameplay revision.
							return yield* Effect.uninterruptible(
								Effect.gen(function* () {
									yield* writeProjectFileSetFx({
										filesystemWrite,
										root: state.paths.root,
										planFx: Effect.succeed({
											writes: [
												{
													target: state.paths.gameFile,
													bytes: new TextEncoder().encode(
														`${JSON.stringify(
															{
																...game,
																version,
															},
															undefined,
															"\t",
														)}\n`,
													),
												},
											],
										}),
									});
									states.set(projectId, {
										...state,
										project: {
											...state.project,
											version,
										},
									});
									return VersionPartsSchema.parse(version);
								}),
							);
						}),
					),
				);
			}).pipe(
				Effect.mapError((cause) =>
					createBuildErrorFn(
						"save-build-version",
						`Build version for Editor project ${projectId} could not be saved.`,
						cause,
					),
				),
			),
		);

	const buildProjectFx: EditorBuildRepositoryService["buildProjectFx"] = ({
		projectId,
		reuseCurrent,
	}) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const state = yield* readStateFx(projectId);
				const previousBuild = builtProjects.get(state.project);
				if (reuseCurrent && previousBuild !== undefined)
					return structuredClone(previousBuild);
				const build = yield* providePlatformFx(
					withProjectLockFx(
						filesystemWrite,
						state.paths.root,
						Effect.gen(function* () {
							yield* ensureProjectGitignoreFx(state.paths);
							const visualCache = yield* createSerapackVisualCacheFx(
								state.paths.root,
							);
							return yield* packDirectoryFx({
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
					),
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
			}).pipe(
				Effect.mapError((cause) =>
					createBuildErrorFn(
						"build-project",
						`Editor project ${projectId} could not be built.`,
						cause,
					),
				),
			),
		);

	const withProjectBuildPathFx = <Value, Failure>(
		{ contentHash, expectedRevision, projectId, requireCurrentProject }: ReadEditorBuildProps,
		useFx: (path: string) => Effect.Effect<Value, Failure, never>,
	) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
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
						const serapackPath = path.join(
							build,
							readSerapackArtifactNameFn(projectId),
						);
						const layout = yield* readSerapackFileLayoutFx(serapackPath);
						if (
							layout.contentHash !== contentHash ||
							layout.manifest.projectRevision !== expectedRevision
						)
							return yield* Effect.fail(
								new Error(
									"The current Editor build does not match the requested artifact.",
								),
							);
						return yield* useFx(serapackPath);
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
