import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { z } from "zod";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { IdSchema } from "~/game-value/schema/IdSchema";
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

/** Binds this host capability without resolving preload during construction. */
export const createElectronEditorProjectHostFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["editor"],
		"statusFn" | "refreshProjectFn" | "onProjectChangedFn"
	>,
) =>
	Effect.succeed({
		readServiceStatusFx: Effect.tryPromise({
			try: () => readApiFn().statusFn(),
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
				parseFn: (value) => ProjectPayloadSchema.parse(value),
				requestMessage: "The editor project refresh request failed.",
				responseMessage: "The editor project refresh response is invalid.",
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
						new EditorProjectHostError({
							operation: "subscribe-project-changes",
							message: "The editor project change subscription failed.",
							cause,
						}),
				}),
				(unsubscribeFn) => Effect.sync(unsubscribeFn),
			).pipe(Effect.asVoid),
	} satisfies EditorProjectHost.Service);
