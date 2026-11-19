import type { z } from "zod";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import { prepareProjectItemUpsertFx } from "~studio/project-authoring/fx/prepareProjectItemUpsertFx";
import { prepareProjectItemDeletionFx } from "~studio/project-authoring/fx/prepareProjectItemDeletionFx";
import { Clock, Effect, Result, type Scope, Semaphore } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareProjectConfigFn } from "~studio/project-authoring/fn/prepareProjectConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { readNextProjectRevisionFn } from "~studio/project-authoring/fn/readNextProjectRevisionFn";
import { assertUniqueLineUidsFx } from "~studio/project-authoring/fx/assertUniqueLineUidsFx";
import { assertSpaceReferencesFx } from "~studio/project-authoring/fx/assertSpaceReferencesFx";
import { assertPlaylistReferencesFx } from "~studio/project-authoring/fx/assertPlaylistReferencesFx";
import { assertAtmosphereReferencesFx } from "~studio/project-authoring/fx/assertAtmosphereReferencesFx";
import { assertMaterialReferencesFx } from "~studio/project-authoring/fx/assertMaterialReferencesFx";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";
import { assertOutcomePositionsFx } from "~studio/project-authoring/fx/assertOutcomePositionsFx";
import { assertProjectResourceReferencesFx } from "~studio/project-authoring/fx/assertProjectResourceReferencesFx";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { serializeProjectSnapshotFn } from "~studio/project-authoring/fn/serializeProjectSnapshotFn";
import { prepareProjectResourcesDeletionFx } from "~studio/project-authoring/fx/prepareProjectResourcesDeletionFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceReplacementSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { NoteFileSchema } from "~studio/project-note/schema/NoteFileSchema";
import { NoteContentSchema } from "~studio/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { assertProjectNoteLinksFx } from "~studio/project-note/fx/assertProjectNoteLinksFx";
import { reconcileProjectNotesFn } from "~studio/project-note/fn/reconcileProjectNotesFn";
import { readNextNoteTimestampFn } from "~studio/project-note/fn/readNextNoteTimestampFn";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";
import { match, P } from "ts-pattern";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { readPortablePathCollisionFn } from "~/game-directory/fn/readPortablePathCollisionFn";
import type { prepareProjectMaterialsFx } from "~studio/project-authoring/fx/prepareProjectMaterialsFx";

interface MemoryProjectState {
	readonly project: ProjectPayloadSchema.Type;
	readonly notes: readonly NoteSchema.Type[];
	readonly sources: ReadonlyMap<number, Pick<MemoryProjectResource, "source" | "pack">>;
}

const isValidMediaUrlFn = (url: MediaUrl): boolean =>
	typeof url === "string"
		? url.length > 0
		: url !== null && url.key.length > 0 && typeof url.useFx === "function";

const errorFn = (operation: ProjectRepositoryOperation, message: string, cause?: unknown) =>
	cause instanceof ProjectRepositoryError && cause.operation === operation
		? cause
		: new ProjectRepositoryError({
				operation,
				message,
				cause,
			});

const cloneResourceFn = (resource: ResourceSchema.Type): MemoryProjectResource.DetachedBinary => ({
	...resource,
	bytes: new Uint8Array(resource.bytes),
});

const cloneSourceFn = (
	source: MemoryProjectResource["source"],
): MemoryProjectResource["source"] => {
	if ("url" in source)
		return {
			url: source.url,
		};
	if ("path" in source)
		return {
			path: source.path,
		};
	return {
		resource: cloneResourceFn(source.resource),
	};
};

const admitUrlSourceFn = (
	source: MemoryProjectResource["source"] | undefined,
): MemoryProjectResource.AdmittedSource | undefined =>
	match(source)
		.with(
			{
				resource: P.select(),
			},
			(resource) => ({
				readResourceFn: () => cloneResourceFn(resource),
			}),
		)
		.otherwise((source) => source);

const cloneNotesFn = (notes: readonly NoteSchema.Type[]) =>
	notes
		.map((note) => ({
			...note,
			itemUids: [
				...note.itemUids,
			],
			resourceUids: [
				...note.resourceUids,
			],
		}))
		.sort((left, right) => right.updatedAtMs - left.updatedAtMs || right.noteId - left.noteId);

const assertItemIdentitiesFx = Effect.fn("assertMemoryProjectItemIdentitiesFx")(function* (
	config: GameConfig,
	operation: ProjectRepositoryOperation,
) {
	for (const [uid, item] of config.itemById) {
		if (uid !== item.uid)
			return yield* Effect.fail(
				errorFn(
					operation,
					`Studio item record key ${JSON.stringify(uid)} differs from item UID ${JSON.stringify(item.uid)}.`,
				),
			);
	}
});

const assertResourceIdentitiesFx = (
	resources: readonly z.infer<typeof ResourceProjectionSchema>[],
	operation: ProjectRepositoryOperation = "upsert-resource",
) =>
	Effect.gen(function* () {
		const targets: string[] = [];
		for (const resource of resources) {
			targets.push(
				`${resource.type}/${resource.uid}.${readResourceExtensionFn(resource.type)}`,
			);
			if (resource.type === "image" || resource.type === "artwork")
				targets.push(`${resource.type}/${resource.uid}.pack.avif`);
		}
		const collision = readPortablePathCollisionFn(targets);
		if (collision !== undefined)
			return yield* Effect.fail(
				errorFn(
					operation,
					`Resource files ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide.`,
				),
			);
	});

export namespace createMemoryProjectRepositoryFx {
	export interface Snapshot {
		readonly project: ProjectPayloadSchema.Type;
		readonly notes: readonly NoteSchema.Type[];
		readonly sources: readonly MemoryProjectResource[];
	}
	export interface Props {
		readonly prepareMaterialsFx?: (
			props: prepareProjectMaterialsFx.Props,
			isPublishedFn: () => boolean,
		) => Effect.Effect<prepareProjectMaterialsFx.Output, unknown, Scope.Scope>;
		readonly projects: readonly ProjectPayloadSchema.Type[];
		readonly notes?: readonly NoteSchema.Type[];
		readonly resources?: readonly MemoryProjectResource[];
		readonly onChangeFx?: (
			snapshot: Snapshot,
			previousProjectId: string,
		) => Effect.Effect<void>;
	}

	export interface Repository extends ProjectRepository.Service {
		readonly readSnapshotFx: (projectId: string) => Effect.Effect<Snapshot | null>;
		readonly replaceProjectFx: (
			snapshot: Snapshot,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly removeProjectFx: (projectId: string) => Effect.Effect<void>;
		readonly saveBuildVersionFx: (props: {
			readonly projectId: string;
			readonly version: VersionPartsSchema.Type;
		}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		readonly upsertResourceSourcesFx: (props: {
			readonly projectId: string;
			readonly expectedRevision?: number;
			readonly admitPublicationFn?: () => ProjectRepositoryError | undefined;
			readonly resources: readonly {
				readonly resource: z.infer<typeof ResourceProjectionSchema>;
				readonly source: MemoryProjectResource["source"];
			}[];
		}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		readonly upsertResourcePackFx: (props: {
			readonly projectId: string;
			readonly resourceUid: number;
			readonly expectedVersion: string;
			readonly expectedSource?: MemoryProjectResource["source"];
			readonly pack: {
				readonly source: MemoryProjectResource["source"];
				readonly size: number;
			};
		}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		/** Returns a detached copy of all current resource bodies. */
		readonly readResourcesFn: () => readonly MemoryProjectResource[];
		/** Pins immutable publication metadata; a binary reader detaches only the requested body. */
		readonly captureResourceSourcesFn: (
			projectId: string,
		) => MemoryProjectResource.ReadSourceFn;
	}
}

const admitMemorySeedsFx = Effect.fn("admitMemoryStudioSeedsFx")(function* ({
	projects,
	notes = [],
	resources = [],
}: createMemoryProjectRepositoryFx.Props) {
	const states = new Map<string, MemoryProjectState>();
	const seeds = yield* Effect.try({
		try: () => ({
			projects: projects.map((project) =>
				ProjectPayloadSchema.parse(serializeProjectFn(project)),
			),
			notes: notes.map((candidate) => {
				const { noteId, projectId, ...body } = NoteSchema.parse(candidate);
				return {
					noteId,
					projectId,
					...NoteFileSchema.parse(body),
				};
			}),
		}),
		catch: (cause) =>
			errorFn("create-project", "The memory Studio project seeds are invalid.", cause),
	});

	for (const project of seeds.projects) {
		if (states.has(project.projectId) || project.projectId !== project.config.meta.id)
			return yield* Effect.fail(
				errorFn(
					"create-project",
					`Studio project identity ${project.projectId} is duplicated or differs from its config.`,
				),
			);
		yield* assertItemIdentitiesFx(project.config, "create-project");
		yield* assertAtmosphereReferencesFx(project.config, "create-project");
		yield* assertMaterialReferencesFx(project.config, "create-project");
		yield* assertConditionReferencesFx(project.config, "create-project");
		yield* assertUniqueLineUidsFx(project.config, "create-project");
		yield* assertResourceIdentitiesFx(project.resources, "create-project");
		if (new Set(project.resources.map(({ uid }) => uid)).size !== project.resources.length)
			return yield* Effect.fail(
				errorFn(
					"create-project",
					`Studio project ${project.projectId} has duplicate resource IDs.`,
				),
			);
		const projectNotes = seeds.notes.filter((note) => note.projectId === project.projectId);
		if (new Set(projectNotes.map(({ noteId }) => noteId)).size !== projectNotes.length)
			return yield* Effect.fail(
				errorFn(
					"create-project",
					`Studio project ${project.projectId} has duplicate note IDs.`,
				),
			);
		yield* Effect.try({
			try: () => ProjectSchema.parse(serializeProjectSnapshotFn(project, projectNotes)),
			catch: (cause) =>
				errorFn("create-project", "The project UID inventory or cursor is invalid.", cause),
		});
		const sources = new Map<number, Pick<MemoryProjectResource, "source" | "pack">>();
		for (const resource of project.resources) {
			const matches = resources.filter(
				({ identity }) =>
					identity.projectId === project.projectId &&
					identity.resourceUid === resource.uid &&
					identity.version === resource.version,
			);
			const source = matches[0]?.source;
			if (matches.length !== 1 || source === undefined)
				return yield* Effect.fail(
					errorFn(
						"create-project",
						`Resource ${project.projectId}/${resource.uid}@${resource.version} requires exactly one memory source.`,
					),
				);
			const admittedSource = yield* Effect.try({
				try: () => {
					if ("url" in source) {
						if (!isValidMediaUrlFn(source.url))
							throw new Error(
								"A memory resource requires a media URL or read capability.",
							);
						return {
							url: source.url,
						};
					}
					if ("path" in source) {
						if (source.path.length === 0)
							throw new Error("A native resource path must be non-empty.");
						return {
							path: source.path,
						};
					}
					const body = ResourceSchema.parse(source.resource);
					if (
						body.uid !== resource.uid ||
						body.type !== resource.type ||
						body.bytes.byteLength !== resource.size
					)
						throw new Error("Memory resource bytes do not match their descriptor.");
					return {
						resource: {
							...body,
							bytes: new Uint8Array(body.bytes),
						},
					};
				},
				catch: (cause) =>
					errorFn("create-project", `Memory resource ${resource.uid} is invalid.`, cause),
			});
			const pack = matches[0]?.pack;
			const visual = resource.type === "artwork" || resource.type === "image";
			if (visual && (resource.pack === undefined || pack === undefined))
				return yield* Effect.fail(
					errorFn("create-project", `Resource ${resource.uid} requires its pack body.`),
				);
			if (!visual && (resource.pack !== undefined || pack !== undefined))
				return yield* Effect.fail(
					errorFn(
						"create-project",
						`Nonvisual resource ${resource.uid} cannot have a pack body.`,
					),
				);
			if (
				// biome-ignore lint/plugin/review-long-condition: An inline pack must match the resource identity, media type and declared size as one consistency check.
				pack !== undefined &&
				"resource" in pack &&
				(pack.resource.uid !== resource.uid ||
					pack.resource.type !== resource.type ||
					pack.resource.bytes.byteLength !== resource.pack?.size)
			)
				return yield* Effect.fail(
					errorFn(
						"create-project",
						`Resource ${resource.uid} pack bytes do not match their descriptor.`,
					),
				);
			sources.set(resource.uid, {
				source: admittedSource,
				...(pack === undefined
					? {}
					: {
							pack: cloneSourceFn(pack),
						}),
			});
		}
		states.set(project.projectId, {
			project,
			notes: cloneNotesFn(projectNotes),
			sources,
		});
	}
	if (
		seeds.notes.some((note) => !states.has(note.projectId)) ||
		resources.some(
			({ identity }) =>
				!states
					.get(identity.projectId)
					?.project.resources.some(
						({ uid, version }) =>
							uid === identity.resourceUid && version === identity.version,
					),
		)
	)
		return yield* Effect.fail(
			errorFn(
				"create-project",
				"Memory notes and resource sources must belong to an admitted project.",
			),
		);
	return states;
});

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
					notes: state.notes,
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
					? Effect.fail(errorFn(operation, `Studio project ${projectId} does not exist.`))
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
				state.notes.map(({ noteId }) => noteId),
			);
			if (new Set(submittedUids).size !== submittedUids.length)
				return yield* Effect.fail(
					errorFn(operation, "Owned UIDs must be globally unique in the project."),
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
									errorFn(
										operation,
										"Material preparation failed; the previous project remains active.",
										cause,
									),
								),
							);
			const nextId = config.meta.id;
			if (nextId !== state.project.projectId && states.has(nextId))
				return yield* Effect.fail(
					errorFn("replace-config", `Studio project ID ${nextId} is already open.`),
				);
			const nowMs = clock.currentTimeMillisUnsafe();
			const nextRevision = readNextProjectRevisionFn({
				nowMs,
				project: state.project,
			});
			if (Result.isFailure(nextRevision))
				return yield* Effect.fail(errorFn(operation, nextRevision.failure));
			const updatedAtMs = nextRevision.success;
			const ownedUids = readProjectOwnedUidsFn(
				config,
				prepared.resources.map(({ uid }) => uid),
				state.notes.map(({ noteId }) => noteId),
			);
			if (new Set(ownedUids).size !== ownedUids.length)
				return yield* Effect.fail(
					errorFn(operation, "Owned UIDs must be globally unique in the project."),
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
			const reconciled = reconcileProjectNotesFn({
				config,
				notes: state.notes,
				nowMs,
				resourceDeletes,
			});
			if (Result.isFailure(reconciled))
				return yield* Effect.fail(errorFn(operation, reconciled.failure));
			const nextNotes = reconciled.success;
			const nextState: MemoryProjectState = {
				project,
				notes: cloneNotesFn(
					nextNotes.map((note) => ({
						...note,
						projectId: nextId,
					})),
				),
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
							errorFn("create-project", "The Studio project is invalid.", cause),
					});
					const projectId = admitted.config.meta.id;
					const initialUids = readProjectOwnedUidsFn(
						admitted.config,
						admitted.resources.map(({ uid }) => uid),
					);
					if (new Set(initialUids).size !== initialUids.length)
						return yield* Effect.fail(
							errorFn(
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
							errorFn(
								"create-project",
								`Studio project ${projectId} already exists.`,
							),
						);
					if (
						new Set(admitted.resources.map(({ uid }) => uid)).size !==
						admitted.resources.length
					)
						return yield* Effect.fail(
							errorFn("create-project", "Studio resource IDs are duplicated."),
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
						notes: [],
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

		const upsertItemFx: ProjectRepository.Service["upsertItemFx"] = ({
			createOnly,
			projectId,
			expectedRevision,
			item: candidate,
		}) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const item = yield* Effect.try({
						try: () => ItemSchema.parse(candidate),
						catch: (cause) =>
							errorFn("upsert-item", "The Studio item is invalid.", cause),
					});
					const state = yield* readStateFx(projectId, "upsert-item");
					if (expectedRevision !== undefined)
						yield* assertRevisionFx(state, expectedRevision, "upsert-item");
					if (createOnly === true && state.project.config.itemById.has(item.uid))
						return yield* Effect.fail(
							errorFn("upsert-item", `Item ${item.uid} already exists.`),
						);
					const config = yield* prepareProjectItemUpsertFx(state.project, item);
					return projectCommitFn(
						yield* commitFx("upsert-item", state, config, state.project.resources),
						state.project.revision,
					);
				}),
			);

		const replaceConfigFx: ProjectRepository.Service["replaceConfigFx"] = ({
			projectId,
			expectedRevision,
			config: candidate,
		}) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const parsed = yield* Effect.try({
						try: () => GameConfigSchema.parse(candidate),
						catch: (cause) =>
							errorFn(
								"replace-config",
								"The Studio project config is invalid.",
								cause,
							),
					});
					const config = prepareGameConfigFn(parsed);
					const state = yield* readStateFx(projectId, "replace-config");
					yield* assertRevisionFx(state, expectedRevision, "replace-config");
					yield* assertItemIdentitiesFx(config, "replace-config");
					yield* assertAtmosphereReferencesFx(config, "replace-config");
					yield* assertMaterialReferencesFx(config, "replace-config");
					yield* assertConditionReferencesFx(config, "replace-config");
					yield* assertUniqueLineUidsFx(config, "replace-config");
					yield* assertSpaceReferencesFx(config, state.project.config, "replace-config");
					yield* assertPlaylistReferencesFx(
						config,
						state.project.config,
						"replace-config",
					);
					yield* assertOutcomePositionsFx(config, state.project.config, "replace-config");
					yield* assertProjectResourceReferencesFx(
						config,
						state.project,
						"replace-config",
					);
					// Recheck shared rules under the permit without applying caller-side normalization.
					const validation = prepareProjectConfigFn({
						candidate: parsed,
						project: state.project,
					});
					if (validation.issues.length > 0)
						return yield* Effect.fail(
							errorFn(
								"replace-config",
								`Project configuration was not saved: ${validation.issueSummary}`,
							),
						);
					return projectCommitFn(
						yield* commitFx("replace-config", state, config, state.project.resources),
						state.project.revision,
					);
				}),
			);

		const deleteItemFx: ProjectRepository.Service["deleteItemFx"] = ({
			projectId,
			expectedRevision,
			itemUid,
			force,
		}) =>
			operations
				.withPermits(1)(
					Effect.gen(function* () {
						const state = yield* readStateFx(projectId, "delete-item");
						yield* assertRevisionFx(state, expectedRevision, "delete-item");
						const config = yield* prepareProjectItemDeletionFx({
							config: state.project.config,
							itemUid,
							force,
						});
						return projectCommitFn(
							yield* commitFx("delete-item", state, config, state.project.resources),
							state.project.revision,
						);
					}),
				)
				.pipe(
					Effect.mapError((cause) =>
						errorFn(
							"delete-item",
							`Item ${itemUid} could not be deleted from project ${projectId}.`,
							cause,
						),
					),
				);

		const saveResourceMetadataFx: ProjectRepository.Service["saveResourceMetadataFx"] = ({
			projectId,
			expectedRevision,
			resourceUid,
			title,
		}) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const state = yield* readStateFx(projectId, "save-resource-metadata");
					yield* assertRevisionFx(state, expectedRevision, "save-resource-metadata");
					if (
						state.project.resources.some(
							(resource) =>
								resource.uid === resourceUid && resource.type === "material",
						)
					)
						return yield* Effect.fail(
							errorFn(
								"save-resource-metadata",
								"Prepared resources are owned by Material Save.",
							),
						);
					if (!state.project.resources.some(({ uid }) => uid === resourceUid))
						return yield* Effect.fail(
							errorFn(
								"save-resource-metadata",
								`Resource ${resourceUid} does not exist.`,
							),
						);
					const metadata = yield* Effect.try({
						try: () =>
							ResourceMetadataSchema.parse({
								title,
							}),
						catch: (cause) =>
							errorFn(
								"save-resource-metadata",
								`Resource ${resourceUid} has invalid metadata.`,
								cause,
							),
					});
					return cloneProjectFn(
						yield* commitFx(
							"save-resource-metadata",
							state,
							state.project.config,
							state.project.resources.map((resource) =>
								resource.uid === resourceUid
									? {
											...resource,
											title: metadata.title,
										}
									: resource,
							),
						),
					);
				}),
			);

		const replaceResourceFx: ProjectRepository.Service["replaceResourceFx"] = ({
			projectId,
			expectedRevision,
			resourceUid,
			resource: candidate,
		}) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const resource = yield* Effect.try({
						try: () => ProjectResourceReplacementSchema.parse(candidate),
						catch: (cause) =>
							errorFn(
								"replace-resource",
								"The replacement resource is invalid.",
								cause,
							),
					});
					if ("path" in resource)
						return yield* Effect.fail(
							errorFn(
								"replace-resource",
								"Native resource file replacement is unavailable in a memory Studio project.",
							),
						);
					const state = yield* readStateFx(projectId, "replace-resource");
					yield* assertRevisionFx(state, expectedRevision, "replace-resource");
					const previous = state.project.resources.find(({ uid }) => uid === resourceUid);
					if (previous === undefined)
						return yield* Effect.fail(
							errorFn("replace-resource", `Resource ${resourceUid} does not exist.`),
						);
					if (previous.type === "material")
						return yield* Effect.fail(
							errorFn(
								"replace-resource",
								"Prepared resources are owned by Material Save.",
							),
						);
					if (resource.uid !== resourceUid || resource.type !== previous.type)
						return yield* Effect.fail(
							errorFn(
								"replace-resource",
								"Replacement must preserve its resource UID and type.",
							),
						);
					return cloneProjectFn(
						yield* commitFx(
							"replace-resource",
							state,
							state.project.config,
							state.project.resources.map((entry) =>
								entry.uid === resourceUid
									? {
											...entry,
											title: resource.title,
										}
									: entry,
							),
						),
					);
				}),
			);

		const deleteResourcesFx: ProjectRepository.Service["deleteResourcesFx"] = ({
			projectId,
			expectedRevision,
			resourceUids,
		}) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const state = yield* readStateFx(projectId, "delete-resource");
					yield* assertRevisionFx(state, expectedRevision, "delete-resource");
					const next = yield* prepareProjectResourcesDeletionFx(
						state.project,
						new Set(resourceUids),
					);
					return cloneProjectFn(
						yield* commitFx(
							"delete-resource",
							state,
							next.config,
							next.resources,
							next.resourceDeletes,
						),
					);
				}),
			);

		const deleteResourceFx: ProjectRepository.Service["deleteResourceFx"] = ({
			resourceUid,
			...props
		}) =>
			deleteResourcesFx({
				...props,
				resourceUids: [
					resourceUid,
				],
			});

		const createNoteFx: ProjectRepository.Service["createNoteFx"] = ({
			projectId,
			content: candidate,
			itemUids,
			resourceUids,
		}) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const fields = yield* Effect.try({
						try: () => ({
							content: NoteContentSchema.parse(candidate),
							itemUids: NoteSchema.shape.itemUids.parse(itemUids),
							resourceUids: NoteSchema.shape.resourceUids.parse(resourceUids),
						}),
						catch: (cause) =>
							errorFn("create-note", "The Studio project note is invalid.", cause),
					});
					const state = yield* readStateFx(projectId, "create-note");
					yield* assertProjectNoteLinksFx(
						state.project,
						fields.itemUids,
						fields.resourceUids,
						"create-note",
					);
					const timestamp = readNextNoteTimestampFn({
						nowMs: clock.currentTimeMillisUnsafe(),
						latestUpdatedAtMs: state.notes[0]?.updatedAtMs,
					});
					if (Result.isFailure(timestamp))
						return yield* Effect.fail(errorFn("create-note", timestamp.failure));
					const createdAtMs = timestamp.success;
					const occupied = new Set(
						readProjectOwnedUidsFn(
							state.project.config,
							state.project.resources.map(({ uid }) => uid),
							state.notes.map(({ noteId }) => noteId),
						),
					);
					const noteId = yield* allocateProjectUidFx(occupied);
					const note = NoteSchema.parse({
						noteId,
						projectId,
						...fields,
						createdAtMs,
						updatedAtMs: createdAtMs,
					});
					yield* publishFx({
						...state,
						notes: cloneNotesFn([
							note,
							...state.notes,
						]),
					});
					return structuredClone(note);
				}),
			);

		const updateNoteFx: ProjectRepository.Service["updateNoteFx"] = (props) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const fields = yield* Effect.try({
						try: () => ({
							noteId: IdSchema.parse(props.noteId),
							expectedUpdatedAtMs: NoteSchema.shape.updatedAtMs.parse(
								props.expectedUpdatedAtMs,
							),
							content: NoteContentSchema.parse(props.content),
							itemUids: NoteSchema.shape.itemUids.parse(props.itemUids),
							resourceUids: NoteSchema.shape.resourceUids.parse(props.resourceUids),
						}),
						catch: (cause) =>
							errorFn("update-note", "The Studio project note is invalid.", cause),
					});
					const state = yield* readStateFx(props.projectId, "update-note");
					const previous = state.notes.find(({ noteId }) => noteId === fields.noteId);
					if (previous === undefined)
						return yield* Effect.fail(
							errorFn(
								"update-note",
								`Studio note ${fields.noteId} does not exist in project ${props.projectId}.`,
							),
						);
					if (previous.updatedAtMs !== fields.expectedUpdatedAtMs)
						return yield* Effect.fail(
							new ProjectRepositoryError({
								operation: "update-note",
								reason: "revision-conflict",
								message: `Studio note ${fields.noteId} changed after it was read.`,
							}),
						);
					yield* assertProjectNoteLinksFx(
						state.project,
						fields.itemUids,
						fields.resourceUids,
						"update-note",
					);
					const timestamp = readNextNoteTimestampFn({
						nowMs: clock.currentTimeMillisUnsafe(),
						latestUpdatedAtMs: state.notes[0]?.updatedAtMs ?? previous.updatedAtMs,
					});
					if (Result.isFailure(timestamp))
						return yield* Effect.fail(errorFn("update-note", timestamp.failure));
					const note = {
						...previous,
						content: fields.content,
						itemUids: fields.itemUids,
						resourceUids: fields.resourceUids,
						updatedAtMs: timestamp.success,
					};
					yield* publishFx({
						...state,
						notes: cloneNotesFn([
							note,
							...state.notes.filter(({ noteId }) => noteId !== note.noteId),
						]),
					});
					return structuredClone(note);
				}),
			);

		const deleteNoteFx: ProjectRepository.Service["deleteNoteFx"] = (props) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const key = yield* Effect.try({
						try: () => ({
							noteId: IdSchema.parse(props.noteId),
							expectedUpdatedAtMs: NoteSchema.shape.updatedAtMs.parse(
								props.expectedUpdatedAtMs,
							),
						}),
						catch: (cause) =>
							errorFn("delete-note", "The Studio note key is invalid.", cause),
					});
					const state = yield* readStateFx(props.projectId, "delete-note");
					const previous = state.notes.find(({ noteId }) => noteId === key.noteId);
					if (previous === undefined)
						return yield* Effect.fail(
							errorFn(
								"delete-note",
								`Studio note ${key.noteId} does not exist in project ${props.projectId}.`,
							),
						);
					if (previous.updatedAtMs !== key.expectedUpdatedAtMs)
						return yield* Effect.fail(
							errorFn(
								"delete-note",
								`Studio note ${key.noteId} changed after it was read.`,
							),
						);
					yield* publishFx({
						...state,
						notes: state.notes.filter(({ noteId }) => noteId !== key.noteId),
					});
				}),
			);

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
							notes: snapshot.notes,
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
								errorFn(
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
			upsertResourceSourcesFx: ({
				projectId,
				expectedRevision,
				resources: candidates,
				admitPublicationFn,
			}) =>
				operations.withPermits(1)(
					Effect.gen(function* () {
						const state = yield* readStateFx(projectId, "upsert-resource");
						if (expectedRevision !== undefined)
							yield* assertRevisionFx(state, expectedRevision, "upsert-resource");
						const resources = new Map(
							state.project.resources.map((resource) => [
								resource.uid,
								resource,
							]),
						);
						const sources = new Map(state.sources);
						const admitted = new Set<number>();
						for (const candidate of candidates) {
							const resource = yield* Effect.try({
								try: () => ResourceProjectionSchema.parse(candidate.resource),
								catch: (cause) =>
									errorFn("upsert-resource", "The resource is invalid.", cause),
							});
							if (
								resource.type === "material" ||
								resources.get(resource.uid)?.type === "material"
							)
								return yield* Effect.fail(
									errorFn(
										"upsert-resource",
										"Prepared resources are owned by Material Save.",
									),
								);
							if (admitted.has(resource.uid))
								return yield* Effect.fail(
									errorFn(
										"upsert-resource",
										`Resource ${resource.uid} is duplicated.`,
									),
								);
							admitted.add(resource.uid);
							const previous = resources.get(resource.uid);
							if (previous !== undefined && previous.type !== resource.type)
								return yield* Effect.fail(
									errorFn(
										"upsert-resource",
										`Resource ${resource.uid} cannot change type.`,
									),
								);
							resources.set(resource.uid, {
								...resource,
								version: yield* allocateIdentityFx,
								...(resource.type === "artwork" || resource.type === "image"
									? {
											pack: {
												size: resource.size,
												version: yield* allocateIdentityFx,
											},
										}
									: {}),
							});
							const source = cloneSourceFn(candidate.source);
							sources.set(resource.uid, {
								source,
								...(resource.type === "artwork" || resource.type === "image"
									? {
											pack: source,
										}
									: {}),
							});
						}
						const nextResources = [
							...resources.values(),
						];
						yield* assertResourceIdentitiesFx(nextResources);
						// Admit lazy native paths and byte-backed sources through the same seed boundary.
						yield* admitMemorySeedsFx({
							projects: [
								{
									...state.project,
									resources: nextResources,
								},
							],
							notes: state.notes,
							resources: yield* Effect.forEach(nextResources, ({ uid, version }) =>
								Effect.gen(function* () {
									const source = sources.get(uid);
									if (source === undefined)
										return yield* Effect.die(
											new Error(`Canonical resource ${uid} has no source.`),
										);
									return {
										identity: {
											projectId,
											resourceUid: uid,
											version,
										},
										...source,
									};
								}),
							),
						});
						return cloneProjectFn(
							yield* commitFx(
								"upsert-resource",
								state,
								state.project.config,
								nextResources,
								undefined,
								sources,
								admitPublicationFn,
							),
						);
					}),
				),
			upsertResourcePackFx: ({
				projectId,
				resourceUid,
				expectedVersion,
				expectedSource,
				pack,
			}) =>
				operations.withPermits(1)(
					Effect.gen(function* () {
						const state = yield* readStateFx(projectId, "optimize-resource");
						const resource = state.project.resources.find(
							({ uid }) => uid === resourceUid,
						);
						const source = state.sources.get(resourceUid);
						if (
							// biome-ignore lint/plugin/review-long-condition: Pack attachment requires an existing visual resource and its primary source before reading pack metadata.
							resource === undefined ||
							source === undefined ||
							(resource.type !== "artwork" && resource.type !== "image")
						)
							return yield* Effect.fail(
								errorFn(
									"optimize-resource",
									`Visual resource ${resourceUid} does not exist.`,
								),
							);
						if (
							resource.version !== expectedVersion ||
							(expectedSource !== undefined && expectedSource !== source.source)
						)
							return yield* Effect.fail(
								errorFn(
									"optimize-resource",
									`Resource ${resourceUid} changed before optimization could commit.`,
								),
							);
						if (
							// biome-ignore lint/plugin/review-long-condition: Pack admission validates the declared length and, for inline bytes, confirms that the declared resource and length match the payload.
							!Number.isSafeInteger(pack.size) ||
							pack.size < 0 ||
							("resource" in pack.source &&
								(pack.source.resource.uid !== resourceUid ||
									pack.source.resource.type !== resource.type ||
									pack.source.resource.bytes.byteLength !== pack.size))
						)
							return yield* Effect.fail(
								errorFn(
									"optimize-resource",
									"The optimized body does not match its resource.",
								),
							);
						const sources = new Map(state.sources);
						sources.set(resourceUid, {
							...source,
							pack: cloneSourceFn(pack.source),
						});
						const version = yield* allocateIdentityFx;
						return cloneProjectFn(
							yield* commitFx(
								"optimize-resource",
								state,
								state.project.config,
								state.project.resources.map((entry) =>
									entry.uid === resourceUid
										? {
												...entry,
												pack: {
													size: pack.size,
													version,
												},
											}
										: entry,
								),
								undefined,
								sources,
							),
						);
					}),
				),
			awaitIdleFx: operations.withPermits(1)(Effect.void),
			awaitProjectIdleFx: () => operations.withPermits(1)(Effect.void),
			createProjectFx,
			upsertItemFx,
			replaceConfigFx,
			deleteItemFx,
			saveResourceMetadataFx,
			replaceResourceFx,
			deleteResourceFx,
			deleteResourcesFx,
			createNoteFx,
			updateNoteFx,
			deleteNoteFx,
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
			listNotesFx: (projectId) =>
				operations.withPermits(1)(
					readStateFx(projectId, "list-notes").pipe(
						Effect.map((state) => cloneNotesFn(state.notes)),
					),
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
			captureResourceSourcesFn: (projectId) => {
				const state = states.get(projectId);
				const resources = state?.project.resources;
				const sourcesByUid = state?.sources;
				return ({ projectId: requestedProjectId, resourceUid, version, body }) => {
					if (requestedProjectId !== projectId) return undefined;
					const resource = resources?.find(({ uid }) => uid === resourceUid);
					if (resource === undefined) return undefined;
					const admittedVersion =
						body === "pack" ? resource.pack?.version : resource.version;
					if (admittedVersion !== version) return undefined;
					const sources = sourcesByUid?.get(resourceUid);
					return admitUrlSourceFn(body === "pack" ? sources?.pack : sources?.source);
				};
			},
			readResourcesFn: () =>
				[
					...states.values(),
				].flatMap(({ project, sources }) =>
					project.resources.map(({ uid, version, pack }) => {
						const source = sources.get(uid);
						if (source === undefined)
							throw new Error(
								`Canonical memory resource ${project.projectId}/${uid} has no source.`,
							);
						return {
							identity: {
								projectId: project.projectId,
								resourceUid: uid,
								version,
							},
							source: cloneSourceFn(source.source),
							...(source.pack === undefined
								? {}
								: {
										pack: cloneSourceFn(source.pack),
										packVersion: pack?.version,
									}),
						};
					}),
				),
		} satisfies createMemoryProjectRepositoryFx.Repository;
	},
);
