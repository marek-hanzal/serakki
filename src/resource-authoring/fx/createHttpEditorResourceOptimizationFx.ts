import { Effect } from "effect";
import { z } from "zod";

import { hc } from "hono/client";
import type { ProjectApi } from "~/project-authoring/http/ProjectApi";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { EditorResourceOptimizationService } from "~/resource-authoring/service/EditorResourceOptimization";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

const optimizeResourcesResultSchema = z
	.object({
		optimizedResourceCount: z.number().int().nonnegative(),
		originalBytes: z.number().int().nonnegative(),
		optimizedBytes: z.number().int().nonnegative(),
		processedResourceCount: z.number().int().nonnegative(),
		project: ProjectPayloadSchema,
	})
	.strict();
/** Owns native SFX silent-edge trimming and its admitted progress stream. */
export const createHttpEditorResourceOptimizationFx = Effect.fn(
	"createHttpEditorResourceOptimizationFx",
)(function* (events: BackendConnection.LocalEvents) {
	const connection = yield* BackendConnection;
	const client = hc<ProjectApi>(`${connection.baseUrl}/projects`, {
		fetch: events.fetchFn,
	});
	const admission = yield* ProjectWriteAdmission;
	const writeFx = <Value>(
		operation: ProjectRepositoryOperation,
		effect: Effect.Effect<Value, ProjectRepositoryError>,
	) => admission.admitWriteFx(operation, effect);
	return {
		optimizeResourcesFx: ({ onProgressFn, ...request }) =>
			writeFx(
				"optimize-resources",
				Effect.acquireUseRelease(
					Effect.sync(() =>
						onProgressFn === undefined
							? undefined
							: events.subscribeFn((event) => {
									if (
										event.type === "optimization-progress" &&
										event.projectId === request.projectId &&
										event.expectedRevision === request.expectedRevision
									)
										onProgressFn(event.progress);
								}),
					),
					() =>
						invokeProjectTransportFx({
							readyFx: events.readyFx,
							operation: "optimize-resources",
							callFn: () =>
								client.resources.optimize
									.$post({
										json: {
											...request,
											resourceUids: [
												...request.resourceUids,
											],
										},
									})
									.then((response) => response.json()),
							parseFn: (value) => optimizeResourcesResultSchema.parse(value),
							requestMessage: "The editor HTTP request failed.",
							responseMessage: "The editor HTTP response is invalid.",
						}),
					(unsubscribeFn) => Effect.sync(() => unsubscribeFn?.()),
				),
			),
	} satisfies EditorResourceOptimizationService;
});
