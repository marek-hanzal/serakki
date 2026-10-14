import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";

import { hc } from "hono/client";
import type { ProjectApi } from "~/project-authoring/http/ProjectApi";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { EditorProjectHostError } from "~/project-authoring/error/EditorProjectHostError";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";

const serviceStatusSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("ready"),
		})
		.strict(),
	z
		.object({
			type: z.literal("unavailable"),
			message: z.string(),
		})
		.strict(),
]);

/** Binds project readiness and invalidation to the selected HTTP backend and optional local invalidations. */
export const createHttpEditorProjectHostFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const events = connection.localEvents;
	const client = hc<ProjectApi>(`${connection.baseUrl}/projects`, {
		fetch: connection.fetchFn,
	});
	return {
		readServiceStatusFx: connection.readyFx.pipe(
			Effect.mapError(
				(cause) =>
					new EditorProjectHostError({
						operation: "read-service-status",
						message: "The editor service status request failed.",
						cause,
					}),
			),
			Effect.andThen(
				Effect.tryPromise({
					try: () => client.status.$get().then((response) => response.json()),
					catch: (cause) =>
						new EditorProjectHostError({
							operation: "read-service-status",
							message: "The editor service status request failed.",
							cause,
						}),
				}).pipe(
					Effect.flatMap((status) =>
						Effect.try({
							try: () => serviceStatusSchema.parse(status),
							catch: (cause) =>
								new EditorProjectHostError({
									operation: "read-service-status",
									message: "The editor service status response is invalid.",
									cause,
								}),
						}),
					),
				),
			),
		),
		refreshProjectFx: (
			projectId,
			options: ProjectRepository.RefreshProjectOptions = {
				allowProjectIdChange: true,
			},
		) =>
			invokeProjectTransportFx({
				callFn: () =>
					client.refresh
						.$post({
							json: {
								projectId,
								allowProjectIdChange: options.allowProjectIdChange,
							},
						})
						.then((response) => response.json()),
				readyFx: connection.readyFx,
				operation: "refresh-project",
				parseFn: (value) => ProjectPayloadSchema.parse(value),
				requestMessage: "The editor project refresh request failed.",
				responseMessage: "The editor project refresh response is invalid.",
			}),
		...(events === undefined
			? {}
			: {
					subscribeProjectChangesFx: (
						listenerFn: (projectId: string) => void,
						projectId?: string,
					) =>
						Effect.acquireRelease(
							Effect.try({
								try: () =>
									events.subscribeFn((event) => {
										if (event.type === "project-changed")
											listenerFn(event.projectId);
										else if (
											event.type === "reconnected" &&
											projectId !== undefined
										)
											listenerFn(projectId);
									}),
								catch: (cause) =>
									new EditorProjectHostError({
										operation: "subscribe-project-changes",
										message: "The editor project change subscription failed.",
										cause,
									}),
							}),
							(unsubscribeFn) => Effect.sync(unsubscribeFn),
						).pipe(Effect.asVoid),
				}),
	} satisfies EditorProjectHost.Service;
});
