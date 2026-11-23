import { projectRefreshFn } from "~studio/project-authoring/serverfn/projectRefreshFn";
import { projectStatusFn } from "~studio/project-authoring/serverfn/projectStatusFn";
import { projectDismissFn } from "~studio/project-authoring/serverfn/projectDismissFn";
import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";
import { StudioConnection } from "~studio/client/service/StudioConnection";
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
/**
 * Binds the desktop project host: readiness, refresh, invalidations and catalog dismissal use the
 * local HTTP backend; native folder dialogs use preload, resolved only when invoked.
 */
export const createDesktopStudioProjectHostFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["studio"],
		"importJsonDirectoryFn" | "openProjectDirectoryFn"
	>,
) =>
	Effect.gen(function* () {
		const connection = yield* StudioConnection;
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
				}),
			subscribeProjectChangesFx: (
				listenerFn: (projectId: string) => void,
				projectId?: string,
			) =>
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
			importJsonDirectoryFx: invokeProjectTransportFx({
				callFn: () => readApiFn().importJsonDirectoryFn(),
				operation: "import-json-directory",
				parseFn: (value) => (value === null ? null : ProjectDescriptorSchema.parse(value)),
			}),
			openProjectDirectoryFx: (root) =>
				invokeProjectTransportFx({
					callFn: () => readApiFn().openProjectDirectoryFn(root),
					operation: "open-project-directory",
					parseFn: () => undefined,
				}),
			dismissInvalidProjectFx: (root) =>
				invokeProjectTransportFx({
					readyFx: connection.readyFx,
					callFn: () =>
						projectDismissFn({
							fetch: connection.fetchFn,
							data: {
								root,
							},
						}),
					operation: "dismiss-invalid-project",
					parseFn: () => undefined,
				}),
		} satisfies StudioProjectHost.Service;
	});
