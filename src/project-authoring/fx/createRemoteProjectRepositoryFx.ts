import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import { Effect, Fiber, Random, Semaphore } from "effect";
import { match, P } from "ts-pattern";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { createProjectAutosaveFx } from "~/project-authoring/fx/createProjectAutosaveFx";
import { readRemoteProjectFx } from "~/project-authoring/fx/readRemoteProjectFx";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~/project-authoring/type/ProjectRepositoryOperation";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";
import { optimizeVisualResourceFx } from "~/game-config-resource/fx/optimizeVisualResourceFx";
import { withBrowserImageProcessingFx } from "~/image-processing/fx/withBrowserImageProcessingFx";
import { prepareProjectMaterialsFx } from "~/project-authoring/fx/prepareProjectMaterialsFx";

export namespace createRemoteProjectRepositoryFx {
	export interface Repository
		extends ProjectRepository.Service,
			Pick<StudioBuildRepository.Service, "saveBuildVersionFx">,
			Pick<
				createMemoryProjectRepositoryFx.Repository,
				"upsertResourceSourcesFx" | "upsertResourcePackFx"
			> {
		readonly refreshProjectFx: (
			projectId: string,
		) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		readonly readResourcesFn: () => readonly MemoryProjectResource[];
		readonly closeFx: Effect.Effect<void>;
	}
}

const errorFn = (operation: ProjectRepositoryOperation, cause: unknown) =>
	cause instanceof ProjectRepositoryError
		? cause
		: new ProjectRepositoryError({
				operation,
				message: `Remote project operation failed: ${operation}.`,
				cause,
			});
const resourcePathFn = (
	root: string,
	resource: {
		readonly uid: string;
		readonly type: ResourceTypeSchema.Type;
	},
	pack = false,
) => {
	if (pack) return `${root}${resource.type}/${resource.uid}.pack.avif`;
	return `${root}${resource.type}/${resource.uid}.${readResourceExtensionFn(resource.type, resource.uid)}`;
};

const parseSnapshotFx = (path: string, bytes: Uint8Array | null) =>
	Effect.try(() => {
		if (bytes === null) throw new Error(`Project ${path} is missing.`);
		return ProjectSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
	});

/** One document owns canonical authored state; Bunny is its single asynchronous persistence target. */
export const createRemoteProjectRepositoryFx = Effect.fn("createRemoteProjectRepositoryFx")(
	function* (
		fileSystem: RemoteFileSystem,
		assertProjectIdAvailableFx: (
			projectId: string,
		) => Effect.Effect<void, ProjectRepositoryError>,
	) {
		const admission = yield* ProjectWriteAdmission;
		const operations = yield* Semaphore.make(1);
		const roots = new Map<string, string>();
		const persisted = new Map<string, Map<string, string>>();
		const autosave = yield* createProjectAutosaveFx({
			persistFx: (snapshot, previousProjectId) =>
				Effect.gen(function* () {
					const project = snapshot.project;
					const root = roots.get(project.projectId) ?? roots.get(previousProjectId);
					if (root === undefined)
						return yield* Effect.fail(
							new Error(`Project ${project.projectId} has no storage root.`),
						);
					const before = persisted.get(root) ?? new Map<string, string>();
					persisted.set(root, before);
					const writeBodyFx = (
						path: string,
						version: string,
						source: MemoryProjectResource["source"] | undefined,
						type: ProjectPayloadSchema.Type["resources"][number]["type"],
					) =>
						Effect.gen(function* () {
							if (before.get(path) === version) return;
							yield* match(source)
								.with(
									{
										resource: P.select(),
									},
									(resource) =>
										fileSystem.writeFx(
											path,
											resource.bytes,
											readResourceContentTypeFn(type),
										),
								)
								.otherwise(() =>
									Effect.fail(
										new Error(
											`Changed cloud resource ${path} has no admitted bytes.`,
										),
									),
								);
							before.set(path, version);
						});
					for (const resource of project.resources) {
						const path = resourcePathFn(root, resource);
						const admitted = snapshot.sources.find(
							({ identity }) =>
								identity.resourceUid === resource.uid &&
								identity.version === resource.version,
						);
						yield* writeBodyFx(path, resource.version, admitted?.source, resource.type);
						if (resource.type === "artwork" || resource.type === "image") {
							if (resource.pack === undefined)
								return yield* Effect.fail(
									new Error(
										`Visual resource ${resource.uid} has no pack metadata.`,
									),
								);
							yield* writeBodyFx(
								resourcePathFn(root, resource, true),
								resource.pack.version,
								admitted?.pack,
								resource.type,
							);
						}
					}
					yield* persistSnapshotFx(serializeProjectSnapshotFn(project, snapshot.notes), {
						writeFx: (bytes) =>
							fileSystem.writeFx(`${root}project.json`, bytes, "application/json"),
					});
					const next = new Map(
						project.resources.flatMap((resource) => {
							const source = [
								resourcePathFn(root, resource),
								resource.version,
							] as const;
							return resource.pack === undefined
								? [
										source,
									]
								: [
										source,
										[
											resourcePathFn(root, resource, true),
											resource.pack.version,
										] as const,
									];
						}),
					);
					const deletes = [
						...before.keys(),
					].filter((path) => !next.has(path));
					if (deletes.length > 0) yield* fileSystem.removeFilesFx(deletes);
					persisted.set(root, next);
				}),
		});
		const core = yield* createMemoryProjectRepositoryFx({
			projects: [],
			onChangeFx: autosave.enqueueFx,
			prepareMaterialsFx: (props) =>
				withBrowserImageProcessingFx(prepareProjectMaterialsFx(props)),
		}).pipe(Effect.orDie);
		const discoverFx = Effect.gen(function* () {
			const entries = yield* fileSystem.listFx("studio/projects/");
			const paths = entries
				.filter(({ path }) => /^studio\/projects\/[^/]+\/project\.json$/.test(path))
				.map(({ path }) => path);
			return {
				paths,
				inventory: entries,
			};
		});
		const installFx = (snapshot: readRemoteProjectFx.Project) =>
			Effect.gen(function* () {
				const root = snapshot.root;
				const previous = yield* core.readSnapshotFx(snapshot.project.projectId);
				if (previous !== null && roots.get(snapshot.project.projectId) !== root)
					return yield* Effect.fail(
						new Error(
							`Project ${snapshot.project.projectId} has duplicate source directories.`,
						),
					);
				yield* core.replaceProjectFx(snapshot);
				roots.set(snapshot.project.projectId, root);
				persisted.set(
					root,
					new Map(
						snapshot.project.resources.flatMap((resource) => {
							const source = [
								resourcePathFn(root, resource),
								resource.version,
							] as const;
							return resource.pack === undefined
								? [
										source,
									]
								: [
										source,
										[
											resourcePathFn(root, resource, true),
											resource.pack.version,
										] as const,
									];
						}),
					),
				);
				return snapshot.project;
			});
		const admitFx = (
			root: string,
			inventory: readonly RemoteFileSystem.File[],
			snapshot?: ProjectSchema.Type,
		) =>
			readRemoteProjectFx(fileSystem, root, {
				snapshot,
				inventory: inventory.filter(({ path }) => path.startsWith(root)),
			}).pipe(Effect.flatMap(installFx));
		const ensureFx = (projectId: string) =>
			Effect.gen(function* () {
				const current = yield* core.readProjectFx(projectId);
				if (current !== null) return current;
				const owned = new Set(roots.values());
				const discovery = yield* discoverFx;
				const paths = discovery.paths.filter(
					(path) => !owned.has(path.slice(0, -"project.json".length)),
				);
				const files = paths.length === 0 ? undefined : yield* fileSystem.readFilesFx(paths);
				const candidates: {
					root: string;
					snapshot: ProjectSchema.Type;
				}[] = [];
				for (const path of paths) {
					const read = files?.get(path);
					const parsed = yield* Effect.gen(function* () {
						const bytes = read === undefined ? null : yield* Effect.fromResult(read);
						return yield* parseSnapshotFx(path, bytes);
					}).pipe(Effect.catch(() => Effect.succeed(null)));
					if (parsed?.config.meta.id === projectId)
						candidates.push({
							root: path.slice(0, -"project.json".length),
							snapshot: parsed,
						});
				}
				if (candidates.length > 1)
					return yield* Effect.fail(
						new Error(`Project ${projectId} has duplicate source directories.`),
					);
				const found = candidates[0];
				return found === undefined
					? null
					: yield* admitFx(found.root, discovery.inventory, found.snapshot);
			});
		const runFx = <A>(
			operation: ProjectRepositoryOperation,
			effect: Effect.Effect<A, unknown>,
		) =>
			operations
				.withPermits(1)(effect)
				.pipe(Effect.mapError((cause) => errorFn(operation, cause)));
		const mutateFx = <A>(
			operation: ProjectRepositoryOperation,
			projectId: string,
			effect: Effect.Effect<A, unknown>,
		) =>
			admission.admitWriteFx(
				operation,
				runFx(
					operation,
					Effect.uninterruptible(
						Effect.gen(function* () {
							if ((yield* ensureFx(projectId)) === null)
								return yield* Effect.fail(
									new Error(`Project ${projectId} does not exist.`),
								);
							return yield* effect;
						}),
					),
				),
			);
		return {
			saveBuildVersionFx: (props) =>
				mutateFx(
					"save-build-version",
					props.projectId,
					core.saveBuildVersionFx(props).pipe(Effect.map((project) => project.version)),
				),
			optimizeResourceFx: (props) =>
				Effect.gen(function* () {
					const current = yield* runFx(
						"optimize-resource",
						Effect.gen(function* () {
							yield* ensureFx(props.projectId);
							const snapshot = yield* core.readSnapshotFx(props.projectId);
							const resource = snapshot?.project.resources.find(
								({ uid }) => uid === props.resourceUid,
							);
							const source = snapshot?.sources.find(
								({ identity }) => identity.resourceUid === props.resourceUid,
							)?.source;
							const root = roots.get(props.projectId);
							if (
								// biome-ignore lint/plugin/review-long-condition: Replacement requires a live project root and the exact versioned visual resource with its source before signing storage writes.
								resource === undefined ||
								source === undefined ||
								root === undefined ||
								resource.version !== props.expectedVersion ||
								(resource.type !== "artwork" && resource.type !== "image")
							)
								return yield* Effect.fail(
									new Error("The visual resource changed before optimization."),
								);
							return {
								resource,
								source,
								root,
							};
						}),
					);
					const bytes = yield* match(current.source)
						.with(
							{
								resource: P.select(),
							},
							(resource) => Effect.succeed(resource.bytes),
						)
						.otherwise(() =>
							fileSystem.readFx(resourcePathFn(current.root, current.resource)),
						);
					if (bytes === null)
						return yield* Effect.fail(new Error("The image source is missing."));
					if (current.resource.type !== "artwork" && current.resource.type !== "image")
						return yield* Effect.fail(new Error("The resource is not an image."));
					const pack = yield* optimizeVisualResourceFx({
						bytes,
						type: current.resource.type,
					}).pipe(
						// Only worker work moves fibers; repository writes retain their admitted fiber.
						withBrowserImageProcessingFx,
						Effect.forkChild,
						Effect.flatMap(Fiber.join),
						Effect.uninterruptible,
					);
					return yield* mutateFx(
						"optimize-resource",
						props.projectId,
						core.upsertResourcePackFx({
							...props,
							expectedSource: current.source,
							pack: {
								size: pack.byteLength,
								source: {
									resource: {
										uid: current.resource.uid,
										type: current.resource.type,
										bytes: pack,
									},
								},
							},
						}),
					);
				}).pipe(Effect.mapError((cause) => errorFn("optimize-resource", cause))),
			awaitIdleFx: operations.withPermits(1)(
				core.awaitIdleFx.pipe(Effect.andThen(autosave.awaitIdleFx)),
			),
			closeFx: autosave.closeFx,
			upsertResourceSourcesFx: (props) =>
				mutateFx("upsert-resource", props.projectId, core.upsertResourceSourcesFx(props)),
			upsertResourcePackFx: (props) =>
				mutateFx("optimize-resource", props.projectId, core.upsertResourcePackFx(props)),
			readPersistenceStatusFx: autosave.readStatusFx,
			readResourcesFn: core.readResourcesFn,
			readProjectFx: (projectId) => runFx("read-project", ensureFx(projectId)),
			refreshProjectFx: (projectId) =>
				runFx(
					"refresh-project",
					Effect.gen(function* () {
						yield* autosave.awaitIdleFx;
						const root = roots.get(projectId);
						if (root === undefined) {
							const project = yield* ensureFx(projectId);
							if (project === null)
								return yield* Effect.fail(
									new Error(`Project ${projectId} does not exist.`),
								);
							return project;
						}
						const fresh = yield* readRemoteProjectFx(fileSystem, root);
						if (
							fresh.project.projectId !== projectId &&
							(yield* ensureFx(fresh.project.projectId)) !== null
						)
							return yield* Effect.fail(
								new Error(`Project ${fresh.project.projectId} already exists.`),
							);
						const project = yield* installFx(fresh);
						if (project.projectId !== projectId) {
							yield* core.removeProjectFx(projectId);
							roots.delete(projectId);
						}
						return project;
					}),
				),
			listProjectsFx: runFx(
				"list-projects",
				Effect.gen(function* () {
					const known = new Set(roots.values());
					const discovery = yield* discoverFx;
					const paths = discovery.paths.filter(
						(path) => !known.has(path.slice(0, -"project.json".length)),
					);
					const files =
						paths.length === 0 ? undefined : yield* fileSystem.readFilesFx(paths);
					const invalid = [];
					for (const path of paths) {
						const root = path.slice(0, -"project.json".length);
						const result = yield* Effect.gen(function* () {
							const read = files?.get(path);
							if (read === undefined)
								return yield* Effect.fail(
									new Error(`Project ${path} has no batch result.`),
								);
							const bytes = yield* Effect.fromResult(read);
							const snapshot = yield* parseSnapshotFx(path, bytes);
							return yield* admitFx(root, discovery.inventory, snapshot);
						}).pipe(Effect.result);
						if (result._tag === "Failure")
							invalid.push({
								type: "invalid" as const,
								root,
								title: root.split("/").at(-2) ?? root,
								validationError: String(result.failure),
							});
					}
					return [
						...(yield* core.listProjectsFx),
						...invalid,
					];
				}),
			),
			listNotesFx: (projectId) =>
				runFx(
					"list-notes",
					ensureFx(projectId).pipe(Effect.andThen(core.listNotesFx(projectId))),
				),
			createProjectFx: (props) =>
				admission.admitWriteFx(
					"create-project",
					runFx(
						"create-project",
						Effect.gen(function* () {
							yield* assertProjectIdAvailableFx(props.config.meta.id);
							return yield* Effect.uninterruptible(
								Effect.gen(function* () {
									const projectId = props.config.meta.id;
									if ((yield* ensureFx(projectId)) !== null)
										return yield* Effect.fail(
											new Error(`Project ${projectId} already exists.`),
										);
									const suffix = Math.abs(yield* Random.nextInt).toString(36);
									const root = `studio/projects/${encodeGameProjectFileStemFn(projectId).replaceAll("%2E", ".")}-${suffix}/`;
									roots.set(projectId, root);
									const created = yield* core.createProjectFx(props);
									return created;
								}),
							);
						}),
					),
				),
			deleteProjectFx: (projectId) =>
				admission.admitWriteFx(
					"delete-project",
					runFx(
						"delete-project",
						Effect.uninterruptible(
							Effect.gen(function* () {
								const project = yield* ensureFx(projectId);
								if (project === null) return;
								yield* autosave.awaitIdleFx;
								const root = roots.get(projectId);
								if (root === undefined)
									return yield* Effect.fail(
										new Error("Missing project storage root."),
									);
								yield* fileSystem.removeFilesFx(
									(yield* fileSystem.listFx(root)).map(({ path }) => path),
								);
								yield* autosave.removeFx(projectId);
								yield* core.removeProjectFx(projectId);
								roots.delete(projectId);
								persisted.delete(root);
							}),
						),
					),
				),
			upsertItemFx: (props) =>
				mutateFx("upsert-item", props.projectId, core.upsertItemFx(props)),
			deleteItemFx: (props) =>
				mutateFx("delete-item", props.projectId, core.deleteItemFx(props)),
			replaceConfigFx: (props) =>
				mutateFx(
					"replace-config",
					props.projectId,
					Effect.gen(function* () {
						const nextId = props.config.meta.id;
						if (nextId !== props.projectId) {
							yield* autosave.awaitIdleFx;
							if ((yield* ensureFx(nextId)) !== null)
								return yield* Effect.fail(
									errorFn(
										"replace-config",
										new Error(`Project ${nextId} already exists.`),
									),
								);
						}
						const result = yield* core.replaceConfigFx(props);
						if (nextId !== props.projectId) {
							const root = roots.get(props.projectId);
							if (root !== undefined) roots.set(nextId, root);
							roots.delete(props.projectId);
						}
						return result;
					}),
				),
			saveResourceMetadataFx: (props) =>
				mutateFx(
					"save-resource-metadata",
					props.projectId,
					core.saveResourceMetadataFx(props),
				),
			replaceResourceFx: (props) =>
				mutateFx("replace-resource", props.projectId, core.replaceResourceFx(props)),
			deleteResourceFx: (props) =>
				mutateFx("delete-resource", props.projectId, core.deleteResourceFx(props)),
			createNoteFx: (props) =>
				mutateFx("create-note", props.projectId, core.createNoteFx(props)),
			updateNoteFx: (props) =>
				mutateFx("update-note", props.projectId, core.updateNoteFx(props)),
			deleteNoteFx: (props) =>
				mutateFx("delete-note", props.projectId, core.deleteNoteFx(props)),
		} satisfies createRemoteProjectRepositoryFx.Repository;
	},
);
