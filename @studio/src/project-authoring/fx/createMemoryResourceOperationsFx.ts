import { Effect } from "effect";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import { prepareProjectResourcesDeletionFx } from "~studio/project-authoring/fx/prepareProjectResourcesDeletionFx";
import { ProjectResourceReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceReplacementSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { MemoryProjectWrite } from "~studio/project-authoring/type/MemoryProjectWrite";

/** Resource descriptor commits (title, replacement metadata, batch deletion); bodies and packs belong to createMemorySourceOperationsFx. */
export const createMemoryResourceOperationsFx = ({
	operations,
	readStateFx,
	assertRevisionFx,
	commitFx,
}: MemoryProjectWrite) => {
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
						(resource) => resource.uid === resourceUid && resource.type === "material",
					)
				)
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
							"save-resource-metadata",
							"Prepared resources are owned by Material Save.",
						),
					);
				if (!state.project.resources.some(({ uid }) => uid === resourceUid))
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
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
						readProjectRepositoryErrorFn(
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
						readProjectRepositoryErrorFn(
							"replace-resource",
							"The replacement resource is invalid.",
							cause,
						),
				});
				if ("path" in resource)
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
							"replace-resource",
							"Native resource file replacement is unavailable in a memory Studio project.",
						),
					);
				const state = yield* readStateFx(projectId, "replace-resource");
				yield* assertRevisionFx(state, expectedRevision, "replace-resource");
				const previous = state.project.resources.find(({ uid }) => uid === resourceUid);
				if (previous === undefined)
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
							"replace-resource",
							`Resource ${resourceUid} does not exist.`,
						),
					);
				if (previous.type === "material")
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
							"replace-resource",
							"Prepared resources are owned by Material Save.",
						),
					);
				if (resource.uid !== resourceUid || resource.type !== previous.type)
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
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

	return Effect.succeed({
		saveResourceMetadataFx,
		replaceResourceFx,
		deleteResourcesFx,
		deleteResourceFx,
	});
};
