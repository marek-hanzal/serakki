// long-file: 504 lines; one canonical memory store: the state map, permit, identity allocator and commit/publish path, and the whole-project lifecycle that creates, replaces, versions, reads and retires entire states.
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { Clock, Effect, Result, type Scope, Semaphore } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { readNextProjectRevisionFn } from "~studio/project-authoring/fn/readNextProjectRevisionFn";
import { admitMemorySeedsFx } from "~studio/project-authoring/fx/admitMemorySeedsFx";
import { assertItemIdentitiesFx } from "~studio/project-authoring/fx/assertItemIdentitiesFx";
import { assertResourceIdentitiesFx } from "~studio/project-authoring/fx/assertResourceIdentitiesFx";
import { assertUniqueLineUidsFx } from "~studio/project-authoring/fx/assertUniqueLineUidsFx";
import { assertAtmosphereReferencesFx } from "~studio/project-authoring/fx/assertAtmosphereReferencesFx";
import { assertMaterialReferencesFx } from "~studio/project-authoring/fx/assertMaterialReferencesFx";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";
import { createMemoryConfigOperationsFx } from "~studio/project-authoring/fx/createMemoryConfigOperationsFx";
import { createMemoryResourceOperationsFx } from "~studio/project-authoring/fx/createMemoryResourceOperationsFx";
import { createMemorySourceOperationsFx } from "~studio/project-authoring/fx/createMemorySourceOperationsFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import type { MemoryProjectState } from "~studio/project-authoring/type/MemoryProjectState";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";
import type { prepareProjectMaterialsFx } from "~studio/project-authoring/fx/prepareProjectMaterialsFx";

export namespace createMemoryProjectRepositoryFx {
	export interface Snapshot {
		readonly project: ProjectPayloadSchema.Type;
		readonly sources: readonly MemoryProjectResource[];
	}
	export interface Props extends admitMemorySeedsFx.Props {
		readonly prepareMaterialsFx?: (
			props: prepareProjectMaterialsFx.Props,
			isPublishedFn: () => boolean,
		) => Effect.Effect<prepareProjectMaterialsFx.Output, unknown, Scope.Scope>;
		readonly onChangeFx?: (
			snapshot: Snapshot,
			previousProjectId: string,
		) => Effect.Effect<void>;
	}

	export interface Repository
		extends ProjectRepository.Service,
			createMemorySourceOperationsFx.Operations {
		readonly readSnapshotFx: (projectId: string) => Effect.Effect<Snapshot | null>;
		readonly replaceProjectFx: (
			snapshot: Snapshot,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly removeProjectFx: (projectId: string) => Effect.Effect<void>;
		readonly saveBuildVersionFx: (props: {
			readonly projectId: string;
			readonly version: VersionPartsSchema.Type;
		}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
	}
}

/** One canonical in-memory project store; writes and idle admission share the same boundary. */
export const createMemoryProjectRepositoryFx = Effect.fn("createMemoryProjectRepositoryFx")(
	function* (settings: createMemoryProjectRepositoryFx.Props) {
		const clock = yield* Clock.Clock;
		const operations = yield* Semaphore.make(1);
		const states = yield* admitMemorySeedsFx(settings);
		const snapshotFx = (state: MemoryProjectState) =>
			Effect.sync(
				(): createMemoryProjectRepositoryFx.Snapshot => ({
					project: state.project,
					sources: state.project.resources.map(({ uid, version }) => {
						const source = state.sources.get(uid);
						if (source === undefined)
							throw new Error(`Canonical resource ${uid} has no source.`);
						return {
							identity: {
								projectId: state.project.projectId,
								resourceUid: uid,
								version,
							},
							...source,
						};
					}),
				}),
			);
		const publishFx = (
			state: MemoryProjectState,
			previousProjectId = state.project.projectId,
			admitPublicationFn?: () => ProjectRepositoryError | undefined,
		) =>
			Effect.gen(function* () {
				// External admission and the canonical write share this synchronous step.
				const rejection = admitPublicationFn?.();
				if (rejection !== undefined) return yield* Effect.fail(rejection);
				states.delete(previousProjectId);
				states.set(state.project.projectId, state);
				yield* settings.onChangeFx?.(yield* snapshotFx(state), previousProjectId) ??
					Effect.void;
			}).pipe(Effect.uninterruptible);
		// A repository lifetime prefix and monotone sequence keep deleted/recreated resources
		// distinct from identities already pinned by older resource sessions.
		let identitySequence = 0;
		const identityPrefix = `memory-${yield* (yield* RuntimeIdentityFx)}`;
		const seededVersions = new Set(
			[
				...states.values(),
			].flatMap(({ project }) => project.resources.map(({ version }) => version)),
		);
		const allocateIdentityFx = Effect.sync(() => {
			let identity: string;
			do {
				identity = `${identityPrefix}-${++identitySequence}`;
			} while (seededVersions.has(identity));
			return identity;
		});
		const readStateFx = (projectId: string, operation: ProjectRepositoryOperation) =>
			Effect.suspend(() => {
				const state = states.get(projectId);
				return state === undefined
					? Effect.fail(
							readProjectRepositoryErrorFn(
								operation,
								`Studio project ${projectId} does not exist.`,
							),
						)
					: Effect.succeed(state);
			});
		const assertRevisionFx = (
			state: MemoryProjectState,
			revision: number,
			operation: ProjectRepositoryOperation,
		) =>
			state.project.revision === revision
				? Effect.void
				: Effect.fail(
						new ProjectRepositoryError({
							operation,
							reason: "revision-conflict",
							message: `Studio project ${state.project.projectId} changed from revision ${revision} to ${state.project.revision} before this write could commit.`,
						}),
					);

		const commitFx = Effect.fn("commitMemoryProjectFx")(function* (
			operation: ProjectRepositoryOperation,
			state: MemoryProjectState,
			config: GameConfig,
			projectResources: ProjectPayloadSchema.Type["resources"],
			resourceDeletes?: ReadonlySet<number>,
			resourceSources: MemoryProjectState["sources"] = state.sources,
			admitPublicationFn?: () => ProjectRepositoryError | undefined,
		) {
			let published = false;
			const submittedUids = readProjectOwnedUidsFn(
				config,
				projectResources.map(({ uid }) => uid),
			);
			if (new Set(submittedUids).size !== submittedUids.length)
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						operation,
						"Owned UIDs must be globally unique in the project.",
					),
				);
			const occupied = new Set(submittedUids);
			// This Set exists only for this unpublished preparation; each channel keeps its issued ID.
			const uidFx = allocateProjectUidFx(occupied).pipe(
				Effect.tap((uid) =>
					Effect.sync(() => {
						occupied.add(uid);
					}),
				),
			);
			const prepared =
				settings.prepareMaterialsFx === undefined
					? {
							materials: config.materials,
							resources: projectResources,
							sources: resourceSources,
						}
					: yield* settings
							.prepareMaterialsFx(
								{
									previous: state.project,
									versionFx: allocateIdentityFx,
									uidFx,
									materials: config.materials,
									resources: projectResources,
									sources: resourceSources,
								},
								() => published,
							)
							.pipe(
								Effect.mapError((cause) =>
									readProjectRepositoryErrorFn(
										operation,
										"Material preparation failed; the previous project remains active.",
										cause,
									),
								),
							);
			const nextId = config.meta.id;
			if (nextId !== state.project.projectId && states.has(nextId))
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						"replace-config",
						`Studio project ID ${nextId} is already open.`,
					),
				);
			const nowMs = clock.currentTimeMillisUnsafe();
			const nextRevision = readNextProjectRevisionFn({
				nowMs,
				project: state.project,
			});
			if (Result.isFailure(nextRevision))
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(operation, nextRevision.failure),
				);
			const updatedAtMs = nextRevision.success;
			const ownedUids = readProjectOwnedUidsFn(
				config,
				prepared.resources.map(({ uid }) => uid),
			);
			if (new Set(ownedUids).size !== ownedUids.length)
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						operation,
						"Owned UIDs must be globally unique in the project.",
					),
				);
			const project: ProjectPayloadSchema.Type = {
				...state.project,
				projectId: nextId,
				title: config.meta.title,
				updatedAtMs,
				revision: updatedAtMs,
				config: {
					...config,
					materials: [
						...prepared.materials,
					],
				},
				resources: [
					...prepared.resources,
				].sort((left, right) => left.uid - right.uid),
			};
			const nextState: MemoryProjectState = {
				project,
				sources:
					resourceDeletes === undefined
						? prepared.sources
						: new Map(
								[
									...prepared.sources,
								].filter(([uid]) => !resourceDeletes.has(uid)),
							),
			};
			yield* publishFx(nextState, state.project.projectId, () => {
				const rejection = admitPublicationFn?.();
				published = rejection === undefined;
				return rejection;
			});
			return project;
		}, Effect.scoped);

		const createProjectFx: ProjectRepository.Service["createProjectFx"] = (props) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const admitted = yield* Effect.try({
						try: () => ({
							version: VersionPartsSchema.parse(props.version),
							config: prepareGameConfigFn(GameConfigSchema.parse(props.config)),
							resources: ResourceSchema.array()
								.parse(props.resources)
								.map((resource) => ({
									...resource,
									bytes: new Uint8Array(resource.bytes),
								})),
						}),
						catch: (cause) =>
							readProjectRepositoryErrorFn(
								"create-project",
								"The Studio project is invalid.",
								cause,
							),
					});
					const projectId = admitted.config.meta.id;
					const initialUids = readProjectOwnedUidsFn(
						admitted.config,
						admitted.resources.map(({ uid }) => uid),
					);
					if (new Set(initialUids).size !== initialUids.length)
						return yield* Effect.fail(
							readProjectRepositoryErrorFn(
								"create-project",
								"Owned UIDs must be globally unique in the project.",
							),
						);
					yield* assertItemIdentitiesFx(admitted.config, "create-project");
					yield* assertAtmosphereReferencesFx(admitted.config, "create-project");
					yield* assertMaterialReferencesFx(admitted.config, "create-project");
					yield* assertConditionReferencesFx(admitted.config, "create-project");
					yield* assertUniqueLineUidsFx(admitted.config, "create-project");
					if (states.has(projectId))
						return yield* Effect.fail(
							readProjectRepositoryErrorFn(
								"create-project",
								`Studio project ${projectId} already exists.`,
							),
						);
					if (
						new Set(admitted.resources.map(({ uid }) => uid)).size !==
						admitted.resources.length
					)
						return yield* Effect.fail(
							readProjectRepositoryErrorFn(
								"create-project",
								"Studio resource IDs are duplicated.",
							),
						);
					const nowMs = clock.currentTimeMillisUnsafe();
					const project: ProjectPayloadSchema.Type = {
						projectId,
						title: admitted.config.meta.title,
						version: admitted.version,
						createdAtMs: nowMs,
						updatedAtMs: nowMs,
						revision: nowMs,
						config: {
							...admitted.config,
						},
						resources: (yield* Effect.forEach(
							admitted.resources,
							({ uid, type, bytes }) =>
								allocateIdentityFx.pipe(
									Effect.map((version) => ({
										uid,
										type,
										title: String(uid),
										size: bytes.byteLength,
										version,
										...(type === "artwork" || type === "image"
											? {
													pack: {
														size: bytes.byteLength,
														version,
													},
												}
											: {}),
									})),
								),
						)).sort((left, right) => left.uid - right.uid),
					};
					yield* assertResourceIdentitiesFx(project.resources, "create-project");
					const sourceState = {
						project,
						sources: new Map(
							admitted.resources.map((resource) => [
								resource.uid,
								{
									source: {
										resource,
									},
									...(resource.type === "artwork" || resource.type === "image"
										? {
												pack: {
													resource,
												},
											}
										: {}),
								},
							]),
						),
					};
					yield* publishFx({
						...sourceState,
						project,
					});
					return cloneProjectFn(project);
				}),
			);

		const configOperations = yield* createMemoryConfigOperationsFx({
			operations,
			readStateFx,
			assertRevisionFx,
			commitFx,
		});
		const resourceOperations = yield* createMemoryResourceOperationsFx({
			operations,
			readStateFx,
			assertRevisionFx,
			commitFx,
		});

		const sourceOperations = yield* createMemorySourceOperationsFx({
			operations,
			states,
			allocateIdentityFx,
			readStateFx,
			assertRevisionFx,
			commitFx,
		});

		return {
			readSnapshotFx: (projectId) =>
				operations.withPermits(1)(
					Effect.suspend(() => {
						const state = states.get(projectId);
						return state === undefined ? Effect.succeed(null) : snapshotFx(state);
					}),
				),
			replaceProjectFx: (snapshot) =>
				operations.withPermits(1)(
					Effect.gen(function* () {
						const admitted = yield* admitMemorySeedsFx({
							projects: [
								snapshot.project,
							],
							resources: snapshot.sources,
						});
						const state = admitted.get(snapshot.project.projectId);
						if (state === undefined)
							return yield* Effect.die(new Error("The admitted project was lost."));
						states.set(state.project.projectId, state);
					}),
				),
			removeProjectFx: (projectId) =>
				operations.withPermits(1)(
					Effect.sync(() => {
						states.delete(projectId);
					}),
				),
			saveBuildVersionFx: ({ projectId, version: candidate }) =>
				operations.withPermits(1)(
					Effect.gen(function* () {
						const version = yield* Effect.try({
							try: () => VersionPartsSchema.parse(candidate),
							catch: (cause) =>
								readProjectRepositoryErrorFn(
									"save-build-version",
									"The output version is invalid.",
									cause,
								),
						});
						const state = yield* readStateFx(projectId, "save-build-version");
						const project = {
							...state.project,
							version,
						};
						yield* publishFx({
							...state,
							project,
						});
						return cloneProjectFn(project);
					}),
				),
			...sourceOperations,
			awaitIdleFx: operations.withPermits(1)(Effect.void),
			awaitProjectIdleFx: () => operations.withPermits(1)(Effect.void),
			createProjectFx,
			...configOperations,
			...resourceOperations,
			deleteProjectFx: (projectId) =>
				operations.withPermits(1)(
					readStateFx(projectId, "delete-project").pipe(
						Effect.andThen(
							Effect.sync(() => {
								states.delete(projectId);
							}),
						),
					),
				),
			readProjectFx: (projectId) =>
				operations.withPermits(1)(
					Effect.sync(() => {
						const state = states.get(projectId);
						return state === undefined ? null : cloneProjectFn(state.project);
					}),
				),
			listProjectsFx: operations.withPermits(1)(
				Effect.sync(() =>
					[
						...states.values(),
					]
						.map(({ project }) => ({
							type: "valid" as const,
							ownership: "managed" as const,
							project: readProjectDescriptorFn(project),
						}))
						.sort(
							(left, right) =>
								right.project.updatedAtMs - left.project.updatedAtMs ||
								left.project.projectId.localeCompare(right.project.projectId),
						),
				),
			),
		} satisfies createMemoryProjectRepositoryFx.Repository;
	},
);
