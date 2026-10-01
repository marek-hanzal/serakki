import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { match } from "ts-pattern";
import { createId } from "@paralleldrive/cuid2";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import { Clock, FileSystem, Path, PlatformError } from "effect";
import { Effect, type Semaphore } from "effect";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { ProjectState } from "../ProjectState";
import { createProjectPathsFx } from "../createProjectPathsFx";
import type { ProjectCatalog } from "./createProjectCatalogFx";
import type { Project } from "~/project-authoring/type/Project";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectDescriptor } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { ProjectCatalogEntrySchema } from "~/project-authoring/schema/ProjectCatalogEntrySchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { cloneProjectFn } from "~/project-authoring/fn/cloneProjectFn";
import { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { readProjectFilesFx } from "./readProjectFilesFx";
import { readProjectNotesFx } from "./readProjectNotesFx";
import { withProjectLockFx } from "./withProjectLockFx";
import { writeProjectFilesFx } from "./writeProjectFilesFx";
import { copyExtractedProjectResourcesFx } from "./copyExtractedProjectResourcesFx";
import type { ExtractedSerapack } from "~/serapack-admission/type/ExtractedSerapack";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";

interface LifecycleOperations {
	readonly dismissInvalidProjectFx: (
		root: string,
	) => Effect.Effect<void, ProjectRepositoryError, never>;

	readonly createProjectFx: (
		props: ProjectRepository.CreateProjectProps,
	) => Effect.Effect<Project, ProjectRepositoryError, never>;
	readonly createExtractedProjectFx: (
		serapack: ExtractedSerapack,
	) => Effect.Effect<Project, ProjectRepositoryError, never>;
	readonly deleteProjectFx: (
		projectId: string,
	) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly listProjectsFx: Effect.Effect<
		ReadonlyArray<ProjectCandidate>,
		ProjectRepositoryError,
		never
	>;
	readonly openProjectFx: (
		props: ProjectRepository.OpenProjectProps,
	) => Effect.Effect<Project, ProjectRepositoryError, never>;
	readonly readProjectFx: (
		projectId: string,
	) => Effect.Effect<Project | null, ProjectRepositoryError, never>;
	readonly readProjectRootFx: (
		projectId: string,
	) => Effect.Effect<string | null, ProjectRepositoryError, never>;
	readonly refreshProjectFx: (
		projectId: string,
	) => Effect.Effect<Project, ProjectRepositoryError, never>;
}

const materializeDescriptorFn = ({
	projectId,
	title,
	version,
	createdAtMs,
	updatedAtMs,
}: Project): ProjectDescriptor => ({
	projectId,
	title,
	version: {
		...version,
	},
	createdAtMs,
	updatedAtMs,
});

const readValidationErrorFn = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

const encodeManagedProjectDirectoryStemFn = (projectId: string) =>
	encodeGameProjectFileStemFn(projectId).replaceAll("%2E", ".");

const errorFn = (
	operation:
		| "create-project"
		| "dismiss-invalid-project"
		| "delete-project"
		| "list-projects"
		| "import-json-directory"
		| "read-project"
		| "refresh-project",
	message: string,
	cause?: unknown,
) =>
	cause instanceof ProjectRepositoryError && cause.operation === operation
		? cause
		: new ProjectRepositoryError({
				operation,
				message,
				cause,
			});

const materializeProjectFx = Effect.fn("materializeProjectFx")(function* (
	catalog: ProjectCatalogEntrySchema.Type,
	filesystemWrite: FilesystemWrite,
) {
	return yield* withProjectLockFx(
		filesystemWrite,
		catalog.root,
		Effect.gen(function* () {
			const paths = yield* createProjectPathsFx(catalog.root);
			const files = yield* readProjectFilesFx(paths.root);
			const projectId = files.config.meta.id;
			const notes = yield* readProjectNotesFx({
				paths,
				projectId,
			});
			return {
				catalog,
				notes,
				paths,
				project: {
					projectId,
					title: files.config.meta.title,
					version: files.serapack,
					createdAtMs: Math.min(catalog.createdAtMs, files.marker.revision),
					updatedAtMs: files.marker.revision,
					revision: files.marker.revision,
					config: prepareGameConfigFn(files.config),
					resources: files.resources,
				},
			} satisfies ProjectState;
		}),
	);
});

export namespace createLifecycleOperationsFx {
	export interface Props {
		readonly catalog: ProjectCatalog;
		readonly filesystemWrite: FilesystemWrite;
		readonly operations: Semaphore.Semaphore;
		readonly projectsRoot: string;
		readonly states: Map<string, ProjectState>;
	}
}

/** Owns project discovery, managed creation, direct-folder open, hard refresh, and deletion. */
export const createLifecycleOperationsFx = Effect.fn("createLifecycleOperationsFx")(function* ({
	catalog,
	filesystemWrite,
	operations,
	projectsRoot,
	states,
}: createLifecycleOperationsFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	yield* fileSystem.makeDirectory(projectsRoot, {
		recursive: true,
	});
	const managedProjectsRoot = yield* fileSystem.realPath(projectsRoot);
	const managedProjectStagingRoot = path.join(
		path.dirname(managedProjectsRoot),
		".project-staging",
	);
	yield* fileSystem.makeDirectory(managedProjectStagingRoot, {
		recursive: true,
	});
	const lifecycleLock = path.join(managedProjectsRoot, ".projects.lock");
	const assertSafeCatalogEntryFx = (entry: ProjectCatalogEntrySchema.Type) =>
		Effect.gen(function* () {
			const root = yield* fileSystem.realPath(path.resolve(entry.root));
			if (entry.ownership === "managed") {
				const relative = path.relative(managedProjectsRoot, root);
				if (
					relative === "" ||
					relative === ".." ||
					relative.startsWith(`..${path.sep}`) ||
					path.isAbsolute(relative)
				)
					return yield* Effect.fail(
						new Error(
							`Managed Editor project root ${entry.root} is outside the managed projects directory.`,
						),
					);
			}
			return ProjectCatalogEntrySchema.parse({
				...entry,
				root,
			});
		});
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
		);
	const materializeFx = (entry: ProjectCatalogEntrySchema.Type) =>
		assertSafeCatalogEntryFx(entry).pipe(
			Effect.flatMap((safeEntry) =>
				providePlatformFx(materializeProjectFx(safeEntry, filesystemWrite)),
			),
		);
	const writeProjectFx = (props: Parameters<typeof writeProjectFilesFx>[0]) =>
		providePlatformFx(writeProjectFilesFx(props));
	const readCandidatesFx = Effect.gen(function* () {
		const candidates: Array<ProjectCandidate> = [];
		const listedRoots = new Set<string>();
		for (const entry of catalog.listFn()) {
			if (entry.dismissed) continue;
			const mounted = [
				...states.values(),
			].find(
				(state) =>
					state.catalog.root === entry.root &&
					state.catalog.ownership === entry.ownership,
			);
			if (mounted !== undefined) {
				if (listedRoots.has(mounted.paths.root)) {
					yield* catalog.removeFx(entry.root).pipe(Effect.catch(() => Effect.void));
					continue;
				}
				listedRoots.add(mounted.paths.root);
				candidates.push({
					type: "valid",
					ownership: mounted.catalog.ownership,
					project: materializeDescriptorFn(mounted.project),
				});
				continue;
			}
			if (!(yield* fileSystem.exists(path.resolve(entry.root)))) {
				yield* catalog.removeFx(entry.root).pipe(Effect.catch(() => Effect.void));
				continue;
			}
			const canonicalRoot = yield* fileSystem.realPath(path.resolve(entry.root));
			if (listedRoots.has(canonicalRoot)) {
				yield* catalog.removeFx(entry.root).pipe(Effect.catch(() => Effect.void));
				continue;
			}
			listedRoots.add(canonicalRoot);
			const existing = [
				...states.values(),
			].find(
				(state) =>
					state.paths.root === canonicalRoot &&
					state.catalog.ownership === entry.ownership,
			);
			if (existing !== undefined) {
				candidates.push({
					type: "valid",
					ownership: existing.catalog.ownership,
					project: materializeDescriptorFn(existing.project),
				});
				continue;
			}
			const materialized = yield* materializeFx(entry).pipe(
				Effect.map((state) => ({
					type: "success" as const,
					state,
				})),
				Effect.catch((cause) =>
					Effect.succeed({
						type: "failure" as const,
						cause,
					}),
				),
			);
			// biome-ignore lint/plugin/review-if-heavy-block: Catalog candidates use ordered independent guards with different cleanup and error outcomes.
			if (materialized.type === "failure") {
				candidates.push({
					type: "invalid",
					root: entry.root,
					title: path.basename(entry.root) || entry.root,
					validationError: readValidationErrorFn(materialized.cause),
				});
				continue;
			}
			const state = materialized.state;
			const duplicateRoot = [
				...states.values(),
			].some(({ paths }) => paths.root === state.paths.root);
			if (duplicateRoot) {
				yield* catalog.removeFx(entry.root).pipe(Effect.catch(() => Effect.void));
				continue;
			}
			if (states.has(state.project.projectId)) {
				candidates.push({
					type: "invalid",
					root: entry.root,
					title: path.basename(entry.root) || entry.root,
					validationError: `Editor project ID ${state.project.projectId} is duplicated by ${entry.root}.`,
				});
				continue;
			}
			states.set(state.project.projectId, state);
			candidates.push({
				type: "valid",
				ownership: state.catalog.ownership,
				project: materializeDescriptorFn(state.project),
			});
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
						{
							type: "invalid",
						},
					],
					() => -1,
				)
				.with(
					[
						{
							type: "invalid",
						},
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
			errorFn("list-projects", "The Editor project catalog could not be refreshed.", cause),
		),
	);

	yield* readCandidatesFx;

	const createManagedProjectFx = Effect.fn("createLifecycleOperationsFx.createManagedProjectFx")(
		function* ({
			projectId,
			version,
			config,
			resources,
			populatePendingFx,
		}: {
			readonly projectId: string;
			readonly version: VersionPartsSchema.Type;
			readonly config: GameConfigSchema.Type;
			readonly resources: ReadonlyArray<ResourceSchema.Type>;
			readonly populatePendingFx?: (
				pendingRoot: string,
			) => Effect.Effect<void, unknown, never>;
		}) {
			yield* assertUniqueLineUidsFx(prepareGameConfigFn(config), "create-project");
			const nowMs = yield* Clock.currentTimeMillis;
			return yield* operations
				.withPermits(1)(
					Effect.gen(function* () {
						if (states.has(projectId))
							return yield* Effect.fail(
								errorFn(
									"create-project",
									`Editor project ${projectId} already exists.`,
								),
							);
						return yield* filesystemWrite.withLockFx(
							lifecycleLock,
							Effect.uninterruptible(
								Effect.gen(function* () {
									const directoryName = `${encodeManagedProjectDirectoryStemFn(projectId)}-${createId()}`;
									const pendingRoot = path.join(
										managedProjectStagingRoot,
										directoryName,
									);
									const root = path.join(managedProjectsRoot, directoryName);
									return yield* Effect.gen(function* () {
										yield* fileSystem.makeDirectory(pendingRoot, {
											recursive: true,
										});
										const marker = GameProjectManifestSchema.parse({
											serakki: SerakkiAppVersion,
											revision: nowMs,
										});
										yield* writeProjectFx({
											root: pendingRoot,
											next: {
												serapack: version,
												marker,
												config,
												resources,
											},
										});
										if (populatePendingFx !== undefined)
											yield* populatePendingFx(pendingRoot);
										yield* fileSystem.rename(pendingRoot, root);
										const entry = ProjectCatalogEntrySchema.parse({
											root: yield* fileSystem.realPath(root),
											ownership: "managed",
											createdAtMs: nowMs,
										});
										const state = yield* materializeFx(entry);
										yield* catalog.addFx(entry);
										states.set(projectId, state);
										return cloneProjectFn(state.project);
									}).pipe(
										Effect.onError(() =>
											Effect.all(
												[
													pendingRoot,
													root,
												].map((target) =>
													fileSystem
														.remove(target, {
															force: true,
															recursive: true,
														})
														.pipe(Effect.ignore),
												),
												{
													discard: true,
												},
											),
										),
									);
								}),
							),
						);
					}),
				)
				.pipe(
					Effect.mapError((cause) =>
						errorFn(
							"create-project",
							"The Editor project could not be created.",
							cause,
						),
					),
				);
		},
	);

	const createProjectFx: LifecycleOperations["createProjectFx"] = ({
		version: candidateVersion,
		config: candidateConfig,
		resources: candidateResources,
	}) =>
		Effect.gen(function* () {
			const { projectId, version, config, resources } = yield* Effect.try({
				try: () => {
					const config = GameConfigSchema.parse(candidateConfig);
					return {
						projectId: config.meta.id,
						version: VersionPartsSchema.parse(candidateVersion),
						config,
						resources: ResourceSchema.array().parse(candidateResources),
					};
				},
				catch: (cause) =>
					errorFn("create-project", "The Editor project is invalid.", cause),
			});
			return yield* createManagedProjectFx({
				projectId,
				version,
				config,
				resources,
			});
		});

	const createExtractedProjectFx: LifecycleOperations["createExtractedProjectFx"] = (serapack) =>
		createManagedProjectFx({
			projectId: serapack.config.meta.id,
			version: parseVersionFn(serapack.version),
			config: serapack.config,
			resources: [],
			populatePendingFx: (pendingRoot) =>
				providePlatformFx(
					copyExtractedProjectResourcesFx({
						resources: serapack.resources,
						root: pendingRoot,
					}),
				),
		});

	const openProjectFx: LifecycleOperations["openProjectFx"] = ({ root: candidateRoot }) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const root = yield* fileSystem.realPath(path.resolve(candidateRoot));
				const existing = [
					...states.values(),
				].find((state) => state.catalog.root === root);
				if (existing !== undefined) return cloneProjectFn(existing.project);
				const catalogEntry = catalog.listFn().find((entry) => entry.root === root);
				const provisionalEntry = ProjectCatalogEntrySchema.parse({
					root,
					ownership: catalogEntry?.ownership ?? "external",
					createdAtMs: catalogEntry?.createdAtMs ?? 0,
				});
				const provisionalState = yield* materializeFx(provisionalEntry);
				const projectId = provisionalState.project.projectId;
				if (states.has(projectId))
					return yield* Effect.fail(
						errorFn(
							"import-json-directory",
							`Editor project ID ${projectId} is already open from another folder.`,
						),
					);
				const entry = ProjectCatalogEntrySchema.parse({
					...provisionalEntry,
					createdAtMs: provisionalState.project.updatedAtMs,
				});
				const state: ProjectState = {
					...provisionalState,
					catalog: entry,
					project: {
						...provisionalState.project,
						createdAtMs: entry.createdAtMs,
					},
				};
				yield* catalog.addFx(entry);
				states.set(projectId, state);
				return cloneProjectFn(state.project);
			}).pipe(
				Effect.mapError((cause) =>
					errorFn(
						"import-json-directory",
						"The selected Editor project folder could not be opened.",
						cause,
					),
				),
			),
		);

	const listProjectsFx: LifecycleOperations["listProjectsFx"] =
		operations.withPermits(1)(readCandidatesFx);

	const readProjectFx: LifecycleOperations["readProjectFx"] = (projectId) =>
		operations.withPermits(1)(
			Effect.sync(() => {
				const state = states.get(projectId);
				return state === undefined ? null : cloneProjectFn(state.project);
			}),
		);

	const readProjectRootFx: LifecycleOperations["readProjectRootFx"] = (projectId) =>
		operations.withPermits(1)(Effect.sync(() => states.get(projectId)?.paths.root ?? null));

	const refreshProjectFx: LifecycleOperations["refreshProjectFx"] = (projectId) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const current = states.get(projectId);
				if (current === undefined)
					return yield* Effect.fail(
						errorFn("refresh-project", `Editor project ${projectId} does not exist.`),
					);
				const refreshed = yield* materializeFx(current.catalog);
				if (
					refreshed.project.projectId !== projectId &&
					states.has(refreshed.project.projectId)
				)
					return yield* Effect.fail(
						errorFn(
							"refresh-project",
							`Editor project ID ${refreshed.project.projectId} is already open from another folder.`,
						),
					);
				states.delete(projectId);
				states.set(refreshed.project.projectId, refreshed);
				return cloneProjectFn(refreshed.project);
			}).pipe(
				Effect.mapError((cause) =>
					errorFn(
						"refresh-project",
						`Editor project ${projectId} could not be refreshed from disk.`,
						cause,
					),
				),
			),
		);

	const dismissInvalidProjectFx: LifecycleOperations["dismissInvalidProjectFx"] = (root) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const candidate = (yield* readCandidatesFx).find(
					(entry) => entry.type === "invalid" && entry.root === root,
				);
				if (candidate === undefined)
					return yield* Effect.fail(
						errorFn(
							"dismiss-invalid-project",
							"The Editor project folder is not a currently blocked project.",
						),
					);
				yield* catalog.dismissFx(root);
			}).pipe(
				Effect.mapError((cause) =>
					errorFn(
						"dismiss-invalid-project",
						"The blocked Editor project could not be removed from Recent.",
						cause,
					),
				),
			),
		);

	const deleteProjectFx: LifecycleOperations["deleteProjectFx"] = (projectId) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const state = states.get(projectId);
				if (state === undefined)
					return yield* Effect.fail(
						errorFn("delete-project", `Editor project ${projectId} does not exist.`),
					);
				if (state.catalog.ownership === "managed")
					yield* filesystemWrite.withLockFx(
						lifecycleLock,
						Effect.uninterruptible(
							assertSafeCatalogEntryFx(state.catalog).pipe(
								// A manually removed root already satisfies physical deletion.
								Effect.catchIf(
									(cause) =>
										PlatformError.isPlatformError(cause) &&
										cause.reason._tag === "NotFound",
									() => Effect.void,
								),
								Effect.andThen(
									fileSystem.remove(state.paths.root, {
										force: true,
										recursive: true,
									}),
								),
								Effect.andThen(Effect.sync(() => states.delete(projectId))),
								Effect.andThen(
									catalog.removeFx(state.catalog.root).pipe(Effect.ignore),
								),
							),
						),
					);
				else {
					yield* catalog.removeFx(state.catalog.root);
					states.delete(projectId);
				}
			}).pipe(
				Effect.mapError((cause) =>
					errorFn(
						"delete-project",
						`Editor project ${projectId} could not be deleted.`,
						cause,
					),
				),
			),
		);

	return {
		createExtractedProjectFx,
		createProjectFx,
		dismissInvalidProjectFx,
		deleteProjectFx,
		listProjectsFx,
		openProjectFx,
		readProjectFx,
		readProjectRootFx,
		refreshProjectFx,
	} satisfies LifecycleOperations;
});
