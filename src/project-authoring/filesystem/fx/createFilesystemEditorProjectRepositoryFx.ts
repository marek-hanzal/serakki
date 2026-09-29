import { cloneProjectFn } from "~/project-authoring/fn/cloneProjectFn";
import type { Project } from "~/project-authoring/type/Project";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path, Semaphore } from "effect";

import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { ProjectState } from "../ProjectState";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { createNoteOperationsFx } from "./createNoteOperationsFx";
import { createProjectCatalogFx } from "./createProjectCatalogFx";
import { createBuildOperationsFx } from "./createBuildOperationsFx";
import { createCommitOperationsFx } from "./createCommitOperationsFx";
import { createLifecycleOperationsFx } from "./createLifecycleOperationsFx";
import { extractSerapackFileFx } from "~/serapack-admission/fx/extractSerapackFileFx";
import { randomUUID } from "node:crypto";

export namespace createFilesystemEditorProjectRepositoryFx {
	export interface Props {
		readonly catalogPath: string;
		readonly fileSystem?: FileSystem.FileSystem;
		readonly projectsRoot: string;
	}
}

const createRepositoryFx = Effect.fn("createFilesystemEditorProjectRepositoryFx")(function* ({
	catalogPath,
	projectsRoot,
}: createFilesystemEditorProjectRepositoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const operations = yield* Semaphore.make(1);
	const filesystemWrite = yield* createFilesystemWriteFx();
	const states = new Map<string, ProjectState>();
	// Accepted Project objects are replaced on writes/Refresh, never mutated in place.
	// Weak keys retain neither unloaded projects nor an independently updated revision counter.
	const publicationTokens = new WeakMap<Project, symbol>();
	const catalog = yield* createProjectCatalogFx({
		catalogPath,
		projectsRoot,
	});
	const projects = yield* createLifecycleOperationsFx({
		catalog,
		filesystemWrite,
		operations,
		projectsRoot,
		states,
	});
	const readStateFx = (projectId: string) => {
		const state = states.get(projectId);
		return state === undefined
			? Effect.fail(
					new ProjectRepositoryError({
						operation: "read-project",
						message: `Editor project ${projectId} does not exist.`,
					}),
				)
			: Effect.succeed(state);
	};
	const commits = yield* createCommitOperationsFx({
		operations,
		readStateFx,
		states,
	});
	const builds = yield* createBuildOperationsFx({
		states,
		filesystemWrite,
		operations,
		readStateFx,
	});
	const notes = yield* createNoteOperationsFx({
		filesystemWrite,
		operations,
		readStateFx,
		states,
	});
	const readProjectSnapshotFx: OwnedEditorProjectRepository["readProjectSnapshotFx"] = (
		projectId,
		knownToken,
	) =>
		operations.withPermits(1)(
			Effect.sync(() => {
				const project = states.get(projectId)?.project;
				if (project === undefined) return null;
				let token = publicationTokens.get(project);
				if (token === undefined) {
					token = Symbol();
					publicationTokens.set(project, token);
				}
				if (token === knownToken)
					return {
						status: "unchanged",
						token,
					};
				return {
					status: "changed",
					token,
					project: cloneProjectFn(project),
				};
			}),
		);
	const repository = {
		awaitIdleFx: operations.withPermits(1)(Effect.void),
		readProjectSnapshotFx,
		readResourceLocationFx: ({
			projectId,
			resourceUid,
		}: {
			readonly projectId: string;
			readonly resourceUid: string;
		}) =>
			operations
				.withPermits(1)(
					Effect.gen(function* () {
						const state = states.get(projectId);
						const resource = state?.project.resources.find(
							(resource) => resource.uid === resourceUid,
						);
						if (state === undefined || resource === undefined) return null;
						const target = yield* state.paths.resourceFileFx(resource);
						return {
							root: state.paths.root,
							path: target,
							type: resource.type,
							version: resource.version,
							size: resource.size,
						};
					}),
				)
				.pipe(
					Effect.mapError(
						(cause) =>
							new ProjectRepositoryError({
								operation: "read-project",
								message: "Editor resource location could not be resolved.",
								cause,
							}),
					),
				),
		...projects,
		...builds,
		...commits,
		...notes,
		importSerapackFileFx: (serapackPath: string) =>
			Effect.gen(function* () {
				const pending = path.join(
					path.dirname(projectsRoot),
					`.serapack-import-${randomUUID()}`,
				);
				return yield* extractSerapackFileFx({
					serapackPath,
					outputRoot: pending,
				}).pipe(
					Effect.flatMap(projects.createExtractedProjectFx),
					Effect.ensuring(
						fileSystem
							.remove(pending, {
								force: true,
								recursive: true,
							})
							.pipe(Effect.ignore),
					),
					Effect.mapError((cause) =>
						cause instanceof ProjectRepositoryError
							? cause
							: new ProjectRepositoryError({
									operation: "import-serapack",
									message: "The Serapack could not be imported into the Editor.",
									cause,
								}),
					),
				);
			}),
		closeFx: operations.withPermits(1)(Effect.void),
	} satisfies OwnedEditorProjectRepository;
	const provideFx = <Value, Failure>(effect: Effect.Effect<Value, Failure, never>) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
		);

	return {
		awaitIdleFx: provideFx(repository.awaitIdleFx),
		readProjectSnapshotFx: (projectId, token) =>
			provideFx(repository.readProjectSnapshotFx(projectId, token)),
		readResourceLocationFx: (props) => provideFx(repository.readResourceLocationFx(props)),
		saveBuildVersionFx: (props) => provideFx(repository.saveBuildVersionFx(props)),
		buildProjectFx: (props) => provideFx(repository.buildProjectFx(props)),
		createProjectFx: (props) => provideFx(repository.createProjectFx(props)),
		importSerapackFileFx: (serapackPath) =>
			provideFx(repository.importSerapackFileFx(serapackPath)),
		dismissInvalidProjectFx: (root) => provideFx(repository.dismissInvalidProjectFx(root)),
		deleteProjectFx: (projectId) => provideFx(repository.deleteProjectFx(projectId)),
		openProjectFx: (props) => provideFx(repository.openProjectFx(props)),
		readProjectFx: (projectId) => provideFx(repository.readProjectFx(projectId)),
		withProjectBuildPathFx: (props, useFx) =>
			provideFx(repository.withProjectBuildPathFx(props, useFx)),
		readProjectRootFx: (projectId) => provideFx(repository.readProjectRootFx(projectId)),
		refreshProjectFx: (projectId) => provideFx(repository.refreshProjectFx(projectId)),
		listProjectsFx: provideFx(repository.listProjectsFx),
		deleteItemFx: (props) => provideFx(repository.deleteItemFx(props)),
		saveResourceMetadataFx: (props) => provideFx(repository.saveResourceMetadataFx(props)),
		deleteResourceFx: (props) => provideFx(repository.deleteResourceFx(props)),
		optimizeResourcesFx: (props) => provideFx(repository.optimizeResourcesFx(props)),
		replaceConfigFx: (props) => provideFx(repository.replaceConfigFx(props)),
		replaceResourceFx: (props) => provideFx(repository.replaceResourceFx(props)),
		upsertItemFx: (props) => provideFx(repository.upsertItemFx(props)),
		upsertResourceFilesFx: (props) => provideFx(repository.upsertResourceFilesFx(props)),
		listNotesFx: (projectId) => provideFx(repository.listNotesFx(projectId)),
		createNoteFx: (props) => provideFx(repository.createNoteFx(props)),
		updateNoteFx: (props) => provideFx(repository.updateNoteFx(props)),
		deleteNoteFx: (key) => provideFx(repository.deleteNoteFx(key)),
		closeFx: provideFx(repository.closeFx),
	} satisfies OwnedEditorProjectRepository;
});

/** Composes one filesystem-backed Editor repository with its Node platform services. */
export const createFilesystemEditorProjectRepositoryFx = (
	props: createFilesystemEditorProjectRepositoryFx.Props,
) =>
	Effect.gen(function* () {
		const fileSystem = props.fileSystem ?? (yield* FileSystem.FileSystem);
		return yield* createRepositoryFx(props).pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
		);
	}).pipe(Effect.provide(NodeServices.layer));
