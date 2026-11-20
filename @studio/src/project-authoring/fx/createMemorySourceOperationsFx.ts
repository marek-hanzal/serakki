// long-file: 310 lines; the memory-only resource-source contract: source and pack upserts and the capture/read views share one per-resource source map and its versions.
import type { z } from "zod";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { cloneMemorySourceFn } from "~studio/project-authoring/fn/cloneMemorySourceFn";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import { admitMemorySeedsFx } from "~studio/project-authoring/fx/admitMemorySeedsFx";
import { assertResourceIdentitiesFx } from "~studio/project-authoring/fx/assertResourceIdentitiesFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { MemoryProjectState } from "~studio/project-authoring/type/MemoryProjectState";
import type { MemoryProjectWrite } from "~studio/project-authoring/type/MemoryProjectWrite";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";

const admitUrlSourceFn = (
	source: MemoryProjectResource["source"] | undefined,
): MemoryProjectResource.AdmittedSource | undefined =>
	match(source)
		.with(
			{
				resource: P.select(),
			},
			(resource) => ({
				readResourceFn: () => ({
					...resource,
					bytes: new Uint8Array(resource.bytes),
				}),
			}),
		)
		.otherwise((source) => source);

export namespace createMemorySourceOperationsFx {
	export interface Props extends MemoryProjectWrite {
		readonly states: ReadonlyMap<string, MemoryProjectState>;
		readonly allocateIdentityFx: Effect.Effect<string>;
	}

	export interface Operations {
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

/** Memory-only resource sources: a source upsert issues a new resource version (and a pack version for artwork and images), a pack write issues a new pack version, and the capture/read views resolve sources by those versions. */
export const createMemorySourceOperationsFx = ({
	operations,
	states,
	allocateIdentityFx,
	readStateFx,
	assertRevisionFx,
	commitFx,
}: createMemorySourceOperationsFx.Props) =>
	Effect.succeed({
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
								readProjectRepositoryErrorFn(
									"upsert-resource",
									"The resource is invalid.",
									cause,
								),
						});
						if (
							resource.type === "material" ||
							resources.get(resource.uid)?.type === "material"
						)
							return yield* Effect.fail(
								readProjectRepositoryErrorFn(
									"upsert-resource",
									"Prepared resources are owned by Material Save.",
								),
							);
						if (admitted.has(resource.uid))
							return yield* Effect.fail(
								readProjectRepositoryErrorFn(
									"upsert-resource",
									`Resource ${resource.uid} is duplicated.`,
								),
							);
						admitted.add(resource.uid);
						const previous = resources.get(resource.uid);
						if (previous !== undefined && previous.type !== resource.type)
							return yield* Effect.fail(
								readProjectRepositoryErrorFn(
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
						const source = cloneMemorySourceFn(candidate.source);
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
					yield* assertResourceIdentitiesFx(nextResources, "upsert-resource");
					// Admit lazy native paths and byte-backed sources through the same seed boundary.
					yield* admitMemorySeedsFx({
						projects: [
							{
								...state.project,
								resources: nextResources,
							},
						],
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
		upsertResourcePackFx: ({ projectId, resourceUid, expectedVersion, expectedSource, pack }) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const state = yield* readStateFx(projectId, "optimize-resource");
					const resource = state.project.resources.find(({ uid }) => uid === resourceUid);
					const source = state.sources.get(resourceUid);
					if (
						// biome-ignore lint/plugin/review-long-condition: Pack attachment requires an existing visual resource and its primary source before reading pack metadata.
						resource === undefined ||
						source === undefined ||
						(resource.type !== "artwork" && resource.type !== "image")
					)
						return yield* Effect.fail(
							readProjectRepositoryErrorFn(
								"optimize-resource",
								`Visual resource ${resourceUid} does not exist.`,
							),
						);
					if (
						resource.version !== expectedVersion ||
						(expectedSource !== undefined && expectedSource !== source.source)
					)
						return yield* Effect.fail(
							readProjectRepositoryErrorFn(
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
							readProjectRepositoryErrorFn(
								"optimize-resource",
								"The optimized body does not match its resource.",
							),
						);
					const sources = new Map(state.sources);
					sources.set(resourceUid, {
						...source,
						pack: cloneMemorySourceFn(pack.source),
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
		captureResourceSourcesFn: (projectId) => {
			const state = states.get(projectId);
			const resources = state?.project.resources;
			const sourcesByUid = state?.sources;
			return ({ projectId: requestedProjectId, resourceUid, version, body }) => {
				if (requestedProjectId !== projectId) return undefined;
				const resource = resources?.find(({ uid }) => uid === resourceUid);
				if (resource === undefined) return undefined;
				const admittedVersion = body === "pack" ? resource.pack?.version : resource.version;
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
						source: cloneMemorySourceFn(source.source),
						...(source.pack === undefined
							? {}
							: {
									pack: cloneMemorySourceFn(source.pack),
									packVersion: pack?.version,
								}),
					};
				}),
			),
	} satisfies createMemorySourceOperationsFx.Operations);
