import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";

import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { StudioProjectHostError } from "~studio/project-authoring/error/StudioProjectHostError";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";

const serviceStatusSchema = z.strictObject({
	type: z.enum([
		"ready",
		"unavailable",
	]),
});

/** Binds this host capability without resolving preload during construction. */
export const createTestStudioProjectHostFx = (
	readApiFn: () => Pick<
		TestRendererApi.Api["studio"],
		| "statusFn"
		| "refreshProjectFn"
		| "onProjectChangedFn"
		| "importJsonDirectoryFn"
		| "openProjectDirectoryFn"
		| "dismissInvalidProjectFn"
	>,
) =>
	Effect.succeed({
		readServiceStatusFx: Effect.tryPromise({
			try: () => readApiFn().statusFn(),
			catch: (cause) => cause,
		}).pipe(
			Effect.flatMap((status) =>
				Effect.try({
					try: () => serviceStatusSchema.parse(status),
					catch: (cause) => cause,
				}),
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
					readApiFn().refreshProjectFn({
						projectId,
						allowProjectIdChange: options.allowProjectIdChange,
					}),
				operation: "refresh-project",
				parseFn: (value) => ({
					project: ProjectPayloadSchema.parse(value),
				}),
			}),
		subscribeProjectChangesFx: (listenerFn) =>
			Effect.acquireRelease(
				Effect.try({
					try: () =>
						readApiFn().onProjectChangedFn((candidate) => {
							const parsed = OpaqueIdSchema.safeParse(candidate);
							if (parsed.success) listenerFn(parsed.data);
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
				callFn: () => readApiFn().dismissInvalidProjectFn(root),
				operation: "dismiss-invalid-project",
				parseFn: () => undefined,
			}),
	} satisfies StudioProjectHost.Service);
