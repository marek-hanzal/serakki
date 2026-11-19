import { projectRefreshFn } from "~studio/project-authoring/serverfn/projectRefreshFn";
import { projectStatusFn } from "~studio/project-authoring/serverfn/projectStatusFn";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { StudioProjectHostError } from "~studio/project-authoring/error/StudioProjectHostError";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";
import { ProjectRefreshPublicationSchema } from "~studio/project-authoring/schema/ProjectRefreshPublicationSchema";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
const serviceStatusSchema = z.strictObject({
	type: z.enum([
		"ready",
		"unavailable",
	]),
});
/** Reads native project readiness and publishes project invalidations from the Studio event channel. */
export const createHttpStudioProjectHostFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const events = connection.localEvents;
	return {
		readServiceStatusFx: connection.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise({
					try: () =>
						projectStatusFn({
							fetch: connection.fetchFn,
						}),
					catch: (cause) => cause,
				}).pipe(
					Effect.flatMap((status) =>
						Effect.try({
							try: () => serviceStatusSchema.parse(status),
							catch: (cause) => cause,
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
					projectRefreshFn({
						fetch: connection.fetchFn,
						data: {
							projectId,
							allowProjectIdChange: options.allowProjectIdChange,
						},
					}),
				readyFx: connection.readyFx,
				operation: "refresh-project",
				parseFn: (value) => ProjectRefreshPublicationSchema.parse(value),
				requestMessage: "The Studio project refresh request failed.",
				responseMessage: "The Studio project refresh response is invalid.",
			}),
		subscribeProjectChangesFx: (listenerFn: (projectId: string) => void, projectId?: string) =>
			Effect.acquireRelease(
				Effect.try({
					try: () =>
						events.subscribeFn((event) => {
							if (event.type === "project-changed") listenerFn(event.projectId);
							else if (event.type === "connected" && projectId !== undefined)
								listenerFn(projectId);
						}),
					catch: (cause) =>
						new StudioProjectHostError({
							operation: "subscribe-project-changes",
							message: "The Studio project change subscription failed.",
							cause,
						}),
				}),
				(unsubscribeFn) => Effect.sync(unsubscribeFn),
			).pipe(Effect.asVoid),
	} satisfies StudioProjectHost.Service;
});
