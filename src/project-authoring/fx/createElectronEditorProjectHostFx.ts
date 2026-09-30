import { Effect } from "effect";
import { z } from "zod";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { EditorSourceExportSchema } from "~/project-authoring/schema/EditorSourceExportSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { EditorProjectHostError } from "~/project-authoring/error/EditorProjectHostError";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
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

/** Resolves the explicit preload transport only when an operation or subscription starts. */
export const createElectronEditorProjectHostFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["editor"],
		| "statusFn"
		| "refreshProjectFn"
		| "importJsonDirectoryFn"
		| "importInstalledSerapackFn"
		| "exportJsonDirectoryFn"
		| "dismissInvalidProjectFn"
		| "openProjectDirectoryFn"
		| "onProjectChangedFn"
	>,
) =>
	Effect.succeed<EditorProjectHost.Service>({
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
		refreshProjectFx: (projectId) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().refreshProjectFn(projectId),
				operation: "refresh-project",
				parseFn: (value) => ProjectPayloadSchema.parse(value),
				requestMessage: "The editor project refresh request failed.",
				responseMessage: "The editor project refresh response is invalid.",
			}),
		importJsonDirectoryFx: invokeProjectTransportFx({
			callFn: () => readApiFn().importJsonDirectoryFn(),
			operation: "import-json-directory",
			parseFn: (value) => (value === null ? null : ProjectDescriptorSchema.parse(value)),
			requestMessage: "The editor JSON import request failed.",
			responseMessage: "The editor JSON import response is invalid.",
		}),
		importInstalledSerapackFx: (packageId) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().importInstalledSerapackFn(packageId),
				operation: "import-serapack",
				parseFn: (value) => ProjectDescriptorSchema.parse(value),
				requestMessage: "The installed Serapack import request failed.",
				responseMessage: "The installed Serapack import response is invalid.",
			}),
		exportJsonDirectoryFx: (projectId) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().exportJsonDirectoryFn(projectId),
				operation: "export-json-directory",
				parseFn: (value) => (value === null ? null : EditorSourceExportSchema.parse(value)),
				requestMessage: "The editor JSON export request failed.",
				responseMessage: "The editor JSON export response is invalid.",
			}),
		dismissInvalidProjectFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().dismissInvalidProjectFn(root),
				operation: "dismiss-invalid-project",
				parseFn: () => undefined,
				requestMessage: "The blocked Editor project could not be removed from Recent.",
				responseMessage: "The Editor project dismissal response is invalid.",
			}),
		openProjectDirectoryFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().openProjectDirectoryFn(root),
				operation: "open-project-directory",
				parseFn: () => undefined,
				requestMessage: "The invalid Editor project folder request failed.",
				responseMessage: "The invalid Editor project folder response is invalid.",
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
	});
