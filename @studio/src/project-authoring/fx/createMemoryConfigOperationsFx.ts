import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import { admitProjectConfigFx } from "~studio/project-authoring/fx/admitProjectConfigFx";
import { prepareProjectItemDeletionFx } from "~studio/project-authoring/fx/prepareProjectItemDeletionFx";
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
				const itemById = new Map(state.project.config.itemById);
				itemById.set(item.uid, item);
				const config: GameConfig = {
					...state.project.config,
					itemById,
				};
				yield* admitProjectConfigFx({
					config,
					previous: state.project,
					operation: "upsert-item",
				});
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
				yield* admitProjectConfigFx({
					config,
					previous: state.project,
					operation: "replace-config",
				});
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
					yield* admitProjectConfigFx({
						config,
						previous: state.project,
						operation: "delete-item",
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
