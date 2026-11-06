import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";

import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StudioProjectHostError } from "~/project-authoring/error/StudioProjectHostError";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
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

/** Binds this host capability without resolving preload during construction. */
export const createTestStudioProjectHostFx = (
	readApiFn: () => Pick<
		TestRendererApi.Api["studio"],
		"statusFn" | "refreshProjectFn" | "onProjectChangedFn"
	>,
) =>
	Effect.succeed({
		readServiceStatusFx: Effect.tryPromise({
			try: () => readApiFn().statusFn(),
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
				requestMessage: "The Studio project refresh request failed.",
				responseMessage: "The Studio project refresh response is invalid.",
			}),
		subscribeProjectChangesFx: (listenerFn) =>
			Effect.acquireRelease(
				Effect.try({
					try: () =>
						readApiFn().onProjectChangedFn((candidate) => {
							const parsed = IdSchema.safeParse(candidate);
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
	} satisfies StudioProjectHost.Service);
