import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { basename, isAbsolute, relative } from "node:path";
import { Cause, FileSystem, Option, Path, Result } from "effect";
import { Data, Effect, type Semaphore } from "effect";

import type { LoadedProjectState } from "~/project-authoring/type/LoadedProjectState";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { createProjectAutosaveFx } from "~/project-authoring/fx/createProjectAutosaveFx";

import type { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import type { ReadStudioBuildProps } from "~/studio-build/type/ReadStudioBuildProps";
import { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";

import { withProjectLockFx } from "~/project-authoring/fx/withProjectLockFx";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { EngineImage } from "~/engine-worker/service/EngineImage";

class StudioProjectBuildOperationError extends Data.TaggedError(
	"StudioProjectBuildOperationError",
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
					cause instanceof StudioProjectBuildOperationError ? cause.message : message,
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
	const image = yield* EngineImage;
	// Native publication identity includes same-marker Refresh. Descriptors never become source truth.
	const builtProjects = new WeakMap<ProjectPayloadSchema.Type, StudioProjectBuildSchema.Type>();
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
			Effect.provideService(EngineImage, image),
		);
	const saveBuildVersionFx: StudioBuildRepository.Service["saveBuildVersionFx"] = ({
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
							`Build version for Studio project ${projectId} could not be saved.`,
							cause,
						),
					),
				),
		);

	const buildProjectFx: StudioBuildRepository.Service["buildProjectFx"] = ({
		projectId,
		reuseCurrent,
	}) =>
		operations
			.withPermits(1)(
				Effect.gen(function* () {
					yield* autosave.awaitProjectIdleFx(projectId);
					const state = yield* readStateFx(projectId);
					const previousBuild = builtProjects.get(state.project);
					if (reuseCurrent && previousBuild !== undefined)
						return structuredClone(previousBuild);
					builtProjects.delete(state.project);
					yield* autosave.enqueueFx(state, projectId);
					yield* autosave.awaitProjectIdleFx(projectId);
					const build = yield* providePlatformFx(
						buildGameDirectoryFx({
							input: state.paths.root,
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
						),
					);
					if (build.packageId !== projectId)
						return yield* Effect.fail(
							new StudioProjectBuildOperationError({
								message: `The built package identity ${build.packageId} does not match Studio project ${projectId}.`,
							}),
						);
					const json = yield* fileSystem.readFileString(
						path.join(build.build, "pack.json"),
					);
					const { resources: builtResources, ...pack } = yield* Effect.try(() =>
						GamePackSchema.parse(JSON.parse(json)),
					);
					const sourceByUid = new Map(
						state.project.resources.map((resource) => [
							resource.uid,
							resource,
						]),
					);
					const resources = yield* Effect.forEach(builtResources, (builtResource) =>
						Effect.gen(function* () {
							const { uid, type, title, size } = builtResource;
							const resource = sourceByUid.get(uid);
							const body =
								type === "artwork" || type === "image" ? resource?.pack : resource;
							if (resource?.type !== type || body === undefined)
								return yield* Effect.fail(
									new Error(`Resource ${uid} has no build source identity.`),
								);
							return {
								uid,
								type,
								title,
								size,
								version: body.version,
								hash: builtResource.version,
							};
						}),
					);
					const artifact = StudioProjectBuildSchema.parse({
						projectId,
						revision: build.projectRevision,
						contentHash: build.contentHash,
						version: build.version,
						size: build.bytes,
						pack,
						resources,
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
						`Studio project ${projectId} could not be built.`,
						cause,
					),
				),
			);

	const withProjectBuildPathFx = <Value, Failure>(
		{ contentHash, expectedRevision, projectId, requireCurrentProject }: ReadStudioBuildProps,
		useFx: (path: string) => Effect.Effect<Value, Failure, never>,
	) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				yield* autosave.awaitProjectIdleFx(projectId);
				const state = yield* readStateFx(projectId);
				// Lock preparation creates parents; reading an artifact never owns recreating its project root.
				yield* fileSystem.access(state.paths.root);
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
									"The selected Studio build no longer matches the current project. Build again.",
								),
							);
						const build = state.paths.build;
						if (!(yield* fileSystem.exists(build)))
							return yield* Effect.fail(new Error("No Studio project build exists."));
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
									"The current Studio build does not match the requested artifact.",
								),
							);
						return yield* useFx(directoryPath);
					}),
				);
			}).pipe(
				Effect.catchCause((cause) => {
					const failure = readExactCauseFailureFn(cause);
					if (Option.isSome(failure))
						return Effect.fail(
							createBuildErrorFn(
								"read-project-build",
								`Studio project ${projectId} build could not be read.`,
								failure.value,
							),
						);
					const error = Cause.findError(cause);
					// Mixed artifact or consumer failures stay fatal across typed transport recovery.
					return Result.isFailure(error)
						? Effect.failCause(error.failure)
						: Effect.die(cause);
				}),
			),
		);

	return {
		saveBuildVersionFx,
		buildProjectFx,
		withProjectBuildPathFx,
	};
});
