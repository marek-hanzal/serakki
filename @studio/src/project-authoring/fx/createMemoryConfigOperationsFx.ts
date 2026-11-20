import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { prepareProjectConfigFn } from "~studio/project-authoring/fn/prepareProjectConfigFn";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import { assertAtmosphereReferencesFx } from "~studio/project-authoring/fx/assertAtmosphereReferencesFx";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";
import { assertItemIdentitiesFx } from "~studio/project-authoring/fx/assertItemIdentitiesFx";
import { assertMaterialReferencesFx } from "~studio/project-authoring/fx/assertMaterialReferencesFx";
import { assertOutcomePositionsFx } from "~studio/project-authoring/fx/assertOutcomePositionsFx";
import { assertPlaylistReferencesFx } from "~studio/project-authoring/fx/assertPlaylistReferencesFx";
import { assertProjectResourceReferencesFx } from "~studio/project-authoring/fx/assertProjectResourceReferencesFx";
import { assertSpaceReferencesFx } from "~studio/project-authoring/fx/assertSpaceReferencesFx";
import { assertUniqueLineUidsFx } from "~studio/project-authoring/fx/assertUniqueLineUidsFx";
import { prepareProjectItemDeletionFx } from "~studio/project-authoring/fx/prepareProjectItemDeletionFx";
import { prepareProjectItemUpsertFx } from "~studio/project-authoring/fx/prepareProjectItemUpsertFx";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { MemoryProjectWrite } from "~studio/project-authoring/type/MemoryProjectWrite";

/** Item and whole-config commits: each validates against the current revision and commits through the memory core. */
export const createMemoryConfigOperationsFx = ({
	operations,
	readStateFx,
	assertRevisionFx,
	commitFx,
}: MemoryProjectWrite) => {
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
						readProjectRepositoryErrorFn(
							"upsert-item",
							"The Studio item is invalid.",
							cause,
						),
				});
				const state = yield* readStateFx(projectId, "upsert-item");
				if (expectedRevision !== undefined)
					yield* assertRevisionFx(state, expectedRevision, "upsert-item");
				if (createOnly === true && state.project.config.itemById.has(item.uid))
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
							"upsert-item",
							`Item ${item.uid} already exists.`,
						),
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
						readProjectRepositoryErrorFn(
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
				yield* assertPlaylistReferencesFx(config, state.project.config, "replace-config");
				yield* assertOutcomePositionsFx(config, state.project.config, "replace-config");
				yield* assertProjectResourceReferencesFx(config, state.project, "replace-config");
				// Recheck shared rules under the permit without applying caller-side normalization.
				const validation = prepareProjectConfigFn({
					candidate: parsed,
					project: state.project,
				});
				if (validation.issues.length > 0)
					return yield* Effect.fail(
						readProjectRepositoryErrorFn(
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
					readProjectRepositoryErrorFn(
						"delete-item",
						`Item ${itemUid} could not be deleted from project ${projectId}.`,
						cause,
					),
				),
			);

	return Effect.succeed({
		upsertItemFx,
		replaceConfigFx,
		deleteItemFx,
	});
};
