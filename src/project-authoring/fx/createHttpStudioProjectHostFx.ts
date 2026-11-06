import { projectRefreshFn } from "~/project-authoring/serverfn/projectRefreshFn";
import { projectStatusFn } from "~/project-authoring/serverfn/projectStatusFn";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { StudioProjectHostError } from "~/project-authoring/error/StudioProjectHostError";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectRefreshPublicationSchema } from "~/project-authoring/schema/ProjectRefreshPublicationSchema";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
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
export const createHttpStudioProjectHostFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const events = connection.localEvents;
	return {
		readServiceStatusFx: connection.readyFx.pipe(
			Effect.mapError(
				(cause) =>
					new StudioProjectHostError({
						operation: "read-service-status",
						message: "The Studio service status request failed.",
						cause,
					}),
			),
			Effect.andThen(
				Effect.tryPromise({
					try: () =>
						projectStatusFn({
							fetch: connection.fetchFn,
						}),
					catch: (cause) =>
						new StudioProjectHostError({
							operation: "read-service-status",
							message: "The Studio service status request failed.",
							cause,
						}),
				}).pipe(
					Effect.flatMap((status) =>
						Effect.try({
							try: () => serviceStatusSchema.parse(status),
							catch: (cause) =>
								new StudioProjectHostError({
									operation: "read-service-status",
									message: "The Studio service status response is invalid.",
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
											event.type === "connected" &&
											projectId !== undefined
										)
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
				}),
	} satisfies StudioProjectHost.Service;
});
