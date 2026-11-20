import { projectItemsUpsertFn } from "~studio/project-authoring/serverfn/projectItemsUpsertFn";
import { projectResourcesReplaceFn } from "~studio/project-authoring/serverfn/projectResourcesReplaceFn";
import { projectConfigFn } from "~studio/project-authoring/serverfn/projectConfigFn";
import { projectReadFn } from "~studio/project-authoring/serverfn/projectReadFn";
import { projectListFn } from "~studio/project-authoring/serverfn/projectListFn";
import { projectResourcesDeleteFn } from "~studio/project-authoring/serverfn/projectResourcesDeleteFn";
import { projectResourcesMetadataFn } from "~studio/project-authoring/serverfn/projectResourcesMetadataFn";
import { projectResourcesOptimizeFn } from "~studio/project-authoring/serverfn/projectResourcesOptimizeFn";
import { projectItemsDeleteFn } from "~studio/project-authoring/serverfn/projectItemsDeleteFn";
import { projectDeleteFn } from "~studio/project-authoring/serverfn/projectDeleteFn";
import { projectCreateFn } from "~studio/project-authoring/serverfn/projectCreateFn";
import { projectIdleFn } from "~studio/project-authoring/serverfn/projectIdleFn";
import { projectPersistenceStatusFn } from "~studio/project-authoring/serverfn/projectPersistenceStatusFn";
import { Effect } from "effect";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectPersistenceStatusSchema } from "~studio/project-authoring/schema/ProjectPersistenceStatusSchema";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";
/** Creates the HTTP project capability; availability remains a separate host query. */
export const createHttpProjectRepositoryFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const callFx = <Value, Parsed>(
		operation: ProjectRepositoryOperation,
		callFn: () => Promise<StudioProjectTransport.Result<Value>>,
		parseFn: (value: Value) => Parsed,
	) =>
		invokeProjectTransportFx({
			operation,
			callFn,
			parseFn,
			readyFx: connection.readyFx,
			requestMessage: "The Studio HTTP request failed.",
			responseMessage: "The Studio HTTP response is invalid.",
		});
	const admission = yield* ProjectWriteAdmission;
	const writeFx = <Value>(
		operation: ProjectRepositoryOperation,
		effect: Effect.Effect<Value, ProjectRepositoryError, never>,
	) => admission.admitWriteFx(operation, effect);
	const awaitIdleFx = (projectId?: string) =>
		callFx(
			"await-idle",
			() =>
				projectIdleFn({
					fetch: connection.fetchFn,
					data: {
						projectId,
					},
				}),
			() => undefined,
		);
	return {
		awaitIdleFx: awaitIdleFx(),
		awaitProjectIdleFx: awaitIdleFx,
		createProjectFx: (request) =>
			writeFx(
				"create-project",
				callFx(
					"create-project",
					() =>
						projectCreateFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		deleteProjectFx: (projectId) =>
			writeFx(
				"delete-project",
				callFx(
					"delete-project",
					() =>
						projectDeleteFn({
							fetch: connection.fetchFn,
							data: {
								projectId,
							},
						}),
					() => undefined,
				),
			),
		deleteItemFx: (request) =>
			writeFx(
				"delete-item",
				callFx(
					"delete-item",
					() =>
						projectItemsDeleteFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectCommitPayloadSchema.parse,
				),
			),
		saveResourceMetadataFx: (request) =>
			writeFx(
				"save-resource-metadata",
				callFx(
					"save-resource-metadata",
					() =>
						projectResourcesMetadataFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		deleteResourcesFx: (request) =>
			writeFx(
				"delete-resource",
				callFx(
					"delete-resource",
					() =>
						projectResourcesDeleteFn({
							fetch: connection.fetchFn,
							data: {
								...request,
								resourceUids: [
									...request.resourceUids,
								],
							},
						}),
					ProjectPayloadSchema.parse,
				),
			),
		deleteResourceFx: (request) =>
			writeFx(
				"delete-resource",
				callFx(
					"delete-resource",
					() =>
						projectResourcesDeleteFn({
							fetch: connection.fetchFn,
							data: {
								projectId: request.projectId,
								expectedRevision: request.expectedRevision,
								resourceUids: [
									request.resourceUid,
								],
							},
						}),
					ProjectPayloadSchema.parse,
				),
			),
		optimizeResourceFx: (request) =>
			writeFx(
				"optimize-resource",
				callFx(
					"optimize-resource",
					() =>
						projectResourcesOptimizeFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		listProjectsFx: callFx(
			"list-projects",
			() =>
				projectListFn({
					fetch: connection.fetchFn,
				}),
			(value) => ProjectCandidateSchema.array().parse(value),
		),
		readProjectFx: (projectId) =>
			callFx(
				"read-project",
				() =>
					projectReadFn({
						fetch: connection.fetchFn,
						data: {
							projectId,
						},
					}),
				(value) => (value === null ? null : ProjectPayloadSchema.parse(value)),
			),
		readPersistenceStatusFx: (projectId) =>
			callFx(
				"read-persistence-status",
				() =>
					projectPersistenceStatusFn({
						fetch: connection.fetchFn,
						data: {
							projectId,
						},
					}),
				(value) => ProjectPersistenceStatusSchema.nullable().parse(value),
			),
		replaceConfigFx: (request) =>
			writeFx(
				"replace-config",
				callFx(
					"replace-config",
					() =>
						projectConfigFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectCommitPayloadSchema.parse,
				),
			),
		replaceResourceFx: (request) =>
			writeFx(
				"replace-resource",
				callFx(
					"replace-resource",
					() =>
						projectResourcesReplaceFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		upsertItemFx: (request) =>
			writeFx(
				"upsert-item",
				callFx(
					"upsert-item",
					() =>
						projectItemsUpsertFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectCommitPayloadSchema.parse,
				),
			),
	} satisfies ProjectRepository.Service;
});
