// long-file: 666 lines; one native project lifecycle owner: catalog discovery, materialization, admission and create/open/refresh/delete/dismiss share the managed root, lifecycle lock and accept step.
import { match, P } from "ts-pattern";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	Cause,
	Effect,
	Exit,
	FileSystem,
	Option,
	Path,
	PlatformError,
	Result,
	type Semaphore,
} from "effect";

import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { createProjectAutosaveFx } from "~studio/project-authoring/fx/createProjectAutosaveFx";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { readVisualIconFx } from "~/game-config-resource/fx/readVisualIconFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { ProjectCatalogEntrySchema } from "~studio/project-authoring/schema/ProjectCatalogEntrySchema";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import type { LoadedProjectState } from "~studio/project-authoring/type/LoadedProjectState";
import type { ProjectState } from "~studio/project-authoring/type/ProjectState";
import { addGitignoreRulesFn } from "~studio/project-authoring/fn/addGitignoreRulesFn";
import { createProjectPathsFx } from "~studio/project-authoring/fx/createProjectPathsFx";
import type { ProjectCatalog } from "~studio/project-authoring/type/ProjectCatalog";
import { readProjectFilesFx } from "~studio/project-authoring/fx/readProjectFilesFx";
import { withProjectLockFx } from "~studio/project-authoring/fx/withProjectLockFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { EngineImage } from "~/engine-worker/service/EngineImage";

const errorFn = (operation: ProjectRepositoryOperation, message: string, cause?: unknown) =>
	cause instanceof ProjectRepositoryError && cause.operation === operation
		? cause
		: new ProjectRepositoryError({
				operation,
				message,
				cause,
			});

const failLifecycleOperationFx = (
	operation: "import-json-directory" | "refresh-project" | "delete-project" | "create-project",
	message: string,
	cause: Cause.Cause<unknown>,
) => {
	const failure = readExactCauseFailureFn(cause);
	if (Option.isSome(failure)) return Effect.fail(errorFn(operation, message, failure.value));
	const error = Cause.findError(cause);
	// A mixed failure must stay fatal across the transport's typed recovery.
	return Result.isFailure(error) ? Effect.failCause(error.failure) : Effect.die(cause);
};

export namespace createLifecycleOperationsFx {
	export interface Props {
		readonly catalog: ProjectCatalog;
		readonly filesystemWrite: FilesystemWrite;
		readonly operations: Semaphore.Semaphore;
		readonly projectsRoot: string;
		readonly states: Map<string, ProjectState>;
		readonly core: createMemoryProjectRepositoryFx.Repository;
		readonly autosave: createProjectAutosaveFx.Autosave;
		readonly readPublicationTokensFx: (
			snapshot: createMemoryProjectRepositoryFx.Snapshot,
		) => Effect.Effect<{
			readonly authoringToken: string;
		}>;
		readonly readStateFx: (
			projectId: string,
		) => Effect.Effect<LoadedProjectState, ProjectRepositoryError>;
	}
}

/** Owns native locations/catalogs. All accepted authored state lives in the shared core. */
export const createLifecycleOperationsFx = Effect.fn("createLifecycleOperationsFx")(function* ({
	catalog,
	filesystemWrite,
	operations,
	projectsRoot,
	states,
	core,
	autosave,
	readPublicationTokensFx,
	readStateFx,
}: createLifecycleOperationsFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const image = yield* EngineImage;
	yield* fileSystem.makeDirectory(projectsRoot, {
		recursive: true,
	});
	const managedRoot = yield* fileSystem.realPath(projectsRoot);
	const stagingRoot = path.join(path.dirname(managedRoot), ".project-staging");
	yield* fileSystem.makeDirectory(stagingRoot, {
		recursive: true,
	});
	const lifecycleLock = path.join(managedRoot, ".projects.lock");
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
			Effect.provideService(EngineImage, image),
		);
	const materializeFx = (candidate: ProjectCatalogEntrySchema.Type) =>
		providePlatformFx(
			Effect.gen(function* () {
				const root = yield* fileSystem.realPath(path.resolve(candidate.root));
				const relative = path.relative(managedRoot, root);
				const outsideManagedRoot =
					relative === "" ||
					relative === ".." ||
					relative.startsWith(`..${path.sep}`) ||
					path.isAbsolute(relative);
				if (candidate.ownership === "managed" && outsideManagedRoot)
					return yield* Effect.fail(
						new Error(
							`Managed Studio project root ${candidate.root} is outside the managed projects directory.`,
						),
					);
				const entry = ProjectCatalogEntrySchema.parse({
					...candidate,
					root,
				});
				return yield* withProjectLockFx(
					filesystemWrite,
					root,
					Effect.gen(function* () {
						const paths = yield* createProjectPathsFx(root);
						const files = yield* readProjectFilesFx(root);
						const projectId = files.config.meta.id;
						const project = {
							projectId,
							title: files.config.meta.title,
							version: files.version,
							createdAtMs: Math.min(entry.createdAtMs, files.marker.revision),
							updatedAtMs: files.marker.revision,
							revision: files.marker.revision,
							config: prepareGameConfigFn(files.config),
							resources: files.resources,
						};
						const sources = yield* Effect.forEach(project.resources, (resource) =>
							Effect.gen(function* () {
								return {
									identity: {
										projectId,
										resourceUid: resource.uid,
										version: resource.version,
									},
									source: {
										path: yield* paths.resourceFileFx(resource),
									},
									pack:
										resource.type === "artwork" || resource.type === "image"
											? {
													path: yield* paths.resourcePackFileFx({
														uid: resource.uid,
														type: resource.type,
													}),
												}
											: undefined,
								};
							}),
						);
						return {
							catalog: entry,
							paths,
							project,
							sources,
							persistedResources: new Map(
								project.resources.map(({ uid, type, version, pack }) => [
									uid,
									{
										type,
										version,
										packVersion: pack?.version,
									},
								]),
							),
						} satisfies LoadedProjectState;
					}),
				);
			}),
		);
	const acceptFx = (state: LoadedProjectState, previousId?: string) =>
		Effect.uninterruptible(
			Effect.gen(function* () {
				yield* core.replaceProjectFx(state);
				if (previousId !== undefined && previousId !== state.project.projectId) {
					yield* core.removeProjectFx(previousId);
					states.delete(previousId);
				}
				states.set(state.project.projectId, {
					catalog: state.catalog,
					paths: state.paths,
					persistedResources: state.persistedResources,
				});
			}),
		);
	const candidateFx = (state: LoadedProjectState) =>
		Effect.gen(function* () {
			const iconUid = state.project.config.resources.icon;
			const iconUrl =
				iconUid === undefined
					? undefined
					: yield* state.paths.artworkFileFx(iconUid).pipe(
							Effect.flatMap(readVisualIconFx),
							Effect.catchCause((cause) => {
								if (Option.isSome(readExactCauseFailureFn(cause)))
									return Effect.succeed(undefined);
								const error = Cause.findError(cause);
								// Mixed failures stay fatal across the catalog and transport's typed recovery.
								return Result.isFailure(error)
									? Effect.failCause(error.failure)
									: Effect.die(cause);
							}),
						);
			return {
				type: "valid" as const,
				ownership: state.catalog.ownership,
				project: readProjectDescriptorFn(state.project),
				...(iconUrl === undefined
					? {}
					: {
							iconUrl,
						}),
			};
		});
	const readCandidatesFx = Effect.gen(function* () {
		const candidates: ProjectCandidateSchema.Type[] = [];
		const roots = new Set<string>();
		for (const entry of catalog.listFn()) {
			if (entry.dismissed) continue;
			const mounted = [
				...states,
			].find(
				([, state]) =>
					state.catalog.root === entry.root &&
					state.catalog.ownership === entry.ownership,
			);
			if (mounted !== undefined) {
				if (roots.has(mounted[1].paths.root)) {
					yield* catalog.removeFx(entry.root).pipe(Effect.ignore);
					continue;
				}
				roots.add(mounted[1].paths.root);
				candidates.push(yield* candidateFx(yield* readStateFx(mounted[0])));
				continue;
			}
			if (
				entry.ownership === "managed" &&
				!(yield* fileSystem.exists(path.resolve(entry.root)))
			) {
				yield* catalog.removeFx(entry.root).pipe(Effect.ignore);
				continue;
			}
			const result = yield* Effect.gen(function* () {
				// Missing external roots stay registered; their path read shares the project's exact-Cause boundary.
				const root = yield* fileSystem.realPath(path.resolve(entry.root));
				if (roots.has(root))
					return {
						type: "duplicate" as const,
					};
				roots.add(root);
				return {
					type: "success" as const,
					state: yield* materializeFx(entry),
				};
			}).pipe(
				Effect.catchCause((cause) => {
					const failure = readExactCauseFailureFn(cause);
					if (Option.isSome(failure))
						return Effect.succeed({
							type: "failure" as const,
							cause: failure.value,
						});
					const error = Cause.findError(cause);
					// A mixed read failure must survive both invalid-card and typed transport recovery.
					return Result.isFailure(error)
						? Effect.failCause(error.failure)
						: Effect.die(cause);
				}),
			);
			if (result.type === "duplicate") {
				yield* catalog.removeFx(entry.root).pipe(Effect.ignore);
				continue;
			}
			if (result.type === "failure") {
				candidates.push({
					type: "invalid",
					root: entry.root,
					title: path.basename(entry.root) || entry.root,
					validationError:
						result.cause instanceof Error ? result.cause.message : String(result.cause),
				});
				continue;
			}
			const state = result.state;
			// biome-ignore lint/plugin/review-if-heavy-block: Catalog cleanup, source admission and duplicate roots have independent outcomes rather than variants of one decision.
			if (states.has(state.project.projectId)) {
				candidates.push({
					type: "invalid",
					root: entry.root,
					title: path.basename(entry.root) || entry.root,
					validationError: `Studio project ID ${state.project.projectId} is duplicated by ${entry.root}.`,
				});
				continue;
			}
			const accepted = yield* acceptFx(state).pipe(Effect.result);
			if (accepted._tag === "Failure") {
				candidates.push({
					type: "invalid",
					root: entry.root,
					title: path.basename(entry.root) || entry.root,
					validationError: accepted.failure.message,
				});
				continue;
			}
			candidates.push(yield* candidateFx(state));
		}
		return candidates.sort((left, right) =>
			match([
				left,
				right,
			])
				.with(
					[
						{
							type: "valid",
						},
						{
							type: "valid",
						},
					],
					([left, right]) =>
						right.project.updatedAtMs - left.project.updatedAtMs ||
						left.project.projectId.localeCompare(right.project.projectId),
				)
				.with(
					[
						{
							type: "valid",
						},
						P._,
					],
					() => -1,
				)
				.with(
					[
						P._,
						{
							type: "valid",
						},
					],
					() => 1,
				)
				.with(
					[
						{
							type: "invalid",
						},
						{
							type: "invalid",
						},
					],
					([left, right]) => left.root.localeCompare(right.root),
				)
				.exhaustive(),
		);
	}).pipe(
		Effect.mapError((cause) =>
			errorFn("list-projects", "The Studio project catalog could not be refreshed.", cause),
		),
	);
	yield* readCandidatesFx;
	const createProjectFx: ProjectRepository.Service["createProjectFx"] = (props) =>
		Effect.gen(function* () {
			return yield* operations.withPermits(1)(
				filesystemWrite
					.withLockFx(
						lifecycleLock,
						Effect.uninterruptible(
							Effect.gen(function* () {
								const directoryName = `${encodeGameProjectFileStemFn(props.config.meta.id).replaceAll("%2E", ".")}-${yield* (yield* RuntimeIdentityFx)}`;
								const pendingRoot = path.join(stagingRoot, directoryName);
								const root = path.join(managedRoot, directoryName);
								const entry = ProjectCatalogEntrySchema.parse({
									root: pendingRoot,
									ownership: "managed",
									createdAtMs: 0,
								});
								const paths = yield* providePlatformFx(
									createProjectPathsFx(pendingRoot),
								);
								const project = yield* core.createProjectFx(props);
								states.set(project.projectId, {
									catalog: entry,
									paths,
									persistedResources: new Map(),
								});
								return yield* Effect.gen(function* () {
									yield* fileSystem.makeDirectory(pendingRoot, {
										recursive: true,
									});
									yield* autosave.awaitProjectIdleFx(project.projectId);
									yield* filesystemWrite.replaceFileFx({
										lock: paths.lockFile,
										target: paths.gitignoreFile,
										bytes: new TextEncoder().encode(addGitignoreRulesFn("")),
									});
									yield* fileSystem.rename(pendingRoot, root);
									const accepted = ProjectCatalogEntrySchema.parse({
										...entry,
										root: yield* fileSystem.realPath(root),
										createdAtMs: project.createdAtMs,
									});
									states.set(project.projectId, {
										catalog: accepted,
										paths: yield* providePlatformFx(createProjectPathsFx(root)),
										persistedResources:
											states.get(project.projectId)?.persistedResources ??
											new Map(),
									});
									yield* catalog.addFx(accepted);
									const opened = yield* materializeFx(accepted);
									yield* acceptFx(opened);
									return cloneProjectFn(opened.project);
								}).pipe(
									Effect.onExitIf(Exit.isFailure, () =>
										Effect.gen(function* () {
											yield* autosave.removeFx(project.projectId);
											yield* core.removeProjectFx(project.projectId);
											states.delete(project.projectId);
											// Each rollback owner runs even when an earlier cleanup fails; finalizers join their Causes.
											yield* fileSystem
												.remove(pendingRoot, {
													force: true,
													recursive: true,
												})
												.pipe(
													Effect.onExit(() =>
														fileSystem.remove(root, {
															force: true,
															recursive: true,
														}),
													),
													Effect.onExit(() => catalog.removeFx(root)),
												);
										}),
									),
								);
							}),
						),
					)
					.pipe(
						Effect.catchCause((cause) =>
							failLifecycleOperationFx(
								"create-project",
								"The Studio project could not be created.",
								cause,
							),
						),
					),
			);
		});
	const openProjectFx: OwnedStudioProjectRepository["openProjectFx"] = ({
		root: candidateRoot,
	}) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const root = yield* fileSystem.realPath(path.resolve(candidateRoot));
				const mounted = [
					...states,
				].find(([, state]) => state.catalog.root === root);
				if (mounted !== undefined)
					return cloneProjectFn((yield* readStateFx(mounted[0])).project);
				const stored = catalog.listFn().find((entry) => entry.root === root);
				const state = yield* materializeFx(
					ProjectCatalogEntrySchema.parse({
						root,
						ownership: stored?.ownership ?? "external",
						createdAtMs: stored?.createdAtMs ?? 0,
					}),
				);
				if (states.has(state.project.projectId))
					return yield* Effect.fail(
						errorFn(
							"import-json-directory",
							`Studio project ID ${state.project.projectId} is already open from another folder.`,
						),
					);
				const entry = ProjectCatalogEntrySchema.parse({
					...state.catalog,
					createdAtMs: state.project.updatedAtMs,
				});
				const accepted = {
					...state,
					catalog: entry,
					project: {
						...state.project,
						createdAtMs: entry.createdAtMs,
					},
				};
				yield* catalog.addFx(entry);
				yield* acceptFx(accepted);
				return cloneProjectFn(accepted.project);
			}).pipe(
				Effect.catchCause((cause) =>
					failLifecycleOperationFx(
						"import-json-directory",
						"The selected Studio project folder could not be opened.",
						cause,
					),
				),
			),
		);
	const refreshProjectFx: OwnedStudioProjectRepository["refreshProjectFx"] = (
		projectId,
		options?: ProjectRepository.RefreshProjectOptions,
	) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				yield* autosave.awaitProjectIdleFx(projectId);
				const current = yield* readStateFx(projectId);
				const state = yield* materializeFx(current.catalog);
				if (
					state.project.projectId !== projectId &&
					options?.allowProjectIdChange === false
				)
					return yield* Effect.fail(
						errorFn(
							"refresh-project",
							"This Refresh requires the project meta.id to remain unchanged.",
						),
					);
				if (state.project.projectId !== projectId && states.has(state.project.projectId))
					return yield* Effect.fail(
						errorFn(
							"refresh-project",
							`Studio project ID ${state.project.projectId} is already open from another folder.`,
						),
					);
				yield* acceptFx(state, projectId);
				// Capture the installed publication before another writer can take the permit.
				const accepted = yield* core.readSnapshotFx(state.project.projectId);
				if (accepted === null)
					return yield* Effect.die("The accepted Refresh lost its project.");
				const { authoringToken } = yield* readPublicationTokensFx(accepted);
				return {
					project: cloneProjectFn(accepted.project),
					token: authoringToken,
				};
			}).pipe(
				Effect.catchCause((cause) =>
					failLifecycleOperationFx(
						"refresh-project",
						`Studio project ${projectId} could not be refreshed from disk.`,
						cause,
					),
				),
			),
		);
	const deleteProjectFx: ProjectRepository.Service["deleteProjectFx"] = (projectId) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				yield* autosave.awaitProjectIdleFx(projectId);
				const state = yield* readStateFx(projectId);
				const removeStateFx = Effect.gen(function* () {
					yield* autosave.removeFx(projectId);
					yield* core.removeProjectFx(projectId);
					states.delete(projectId);
				});
				if (state.catalog.ownership === "managed")
					return yield* filesystemWrite.withLockFx(
						lifecycleLock,
						Effect.uninterruptible(
							Effect.gen(function* () {
								yield* fileSystem.realPath(state.paths.root).pipe(
									Effect.flatMap((root) => {
										const relative = path.relative(managedRoot, root);
										return relative === "" ||
											relative === ".." ||
											relative.startsWith(`..${path.sep}`) ||
											path.isAbsolute(relative)
											? Effect.fail(
													new Error(
														"The managed project root is outside the projects directory.",
													),
												)
											: fileSystem.remove(root, {
													force: true,
													recursive: true,
												});
									}),
									Effect.catchCause((cause) => {
										const failure = readExactCauseFailureFn(cause);
										return Option.isSome(failure) &&
											PlatformError.isPlatformError(failure.value) &&
											failure.value.reason._tag === "NotFound"
											? Effect.void
											: Effect.failCause(cause);
									}),
								);
								// Once the root is gone, retire memory even if catalog cleanup fails or the caller leaves.
								yield* catalog.removeFx(state.catalog.root).pipe(
									Effect.catchCause((cause) =>
										Option.isSome(readExactCauseFailureFn(cause))
											? Effect.void
											: Effect.failCause(cause),
									),
									Effect.ensuring(removeStateFx),
								);
							}),
						),
					);
				yield* catalog.removeFx(state.catalog.root);
				yield* removeStateFx;
			}).pipe(
				Effect.catchCause((cause) =>
					failLifecycleOperationFx(
						"delete-project",
						`Studio project ${projectId} could not be deleted.`,
						cause,
					),
				),
			),
		);
	const dismissInvalidProjectFx: OwnedStudioProjectRepository["dismissInvalidProjectFx"] = (
		root,
	) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				if (
					!(yield* readCandidatesFx).some(
						(candidate) => candidate.type === "invalid" && candidate.root === root,
					)
				)
					return yield* Effect.fail(
						errorFn(
							"dismiss-invalid-project",
							"The Studio project folder is not a currently blocked project.",
						),
					);
				yield* catalog.dismissFx(root);
			}),
		);
	return {
		createProjectFx,
		openProjectFx,
		refreshProjectFx,
		deleteProjectFx,
		dismissInvalidProjectFx,
		listProjectsFx: operations.withPermits(1)(readCandidatesFx),
		readProjectRootFx: (projectId: string) =>
			operations.withPermits(1)(Effect.sync(() => states.get(projectId)?.paths.root ?? null)),
	};
});
