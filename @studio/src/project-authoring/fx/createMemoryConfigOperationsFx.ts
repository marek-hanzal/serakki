import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import { admitProjectConfigFx } from "~studio/project-authoring/fx/admitProjectConfigFx";
import { prepareProjectItemDeletionFx } from "~studio/project-authoring/fx/prepareProjectItemDeletionFx";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { MemoryProjectWrite } from "~studio/project-authoring/type/MemoryProjectWrite";

/** Whole-config replacement and Item deletion: each validates against the current revision and commits through the memory core. */
export const createMemoryConfigOperationsFx = ({
	operations,
	readStateFx,
	assertRevisionFx,
	commitFx,
}: MemoryProjectWrite) => {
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
		replaceConfigFx,
		deleteItemFx,
	});
};
