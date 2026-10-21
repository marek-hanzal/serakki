import { Effect } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { StudioSourceExportSchema } from "~/project-authoring/schema/StudioSourceExportSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { StudioProjectTransfer } from "~/project-authoring/service/StudioProjectTransfer";

/** Binds this host capability without resolving preload during construction. */
export const createElectronStudioProjectTransferFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["studio"],
		"importJsonDirectoryFn" | "exportJsonDirectoryFn"
	>,
) =>
	Effect.succeed({
		importJsonDirectoryFx: invokeProjectTransportFx({
			callFn: () => readApiFn().importJsonDirectoryFn(),
			operation: "import-json-directory",
			parseFn: (value) => (value === null ? null : ProjectDescriptorSchema.parse(value)),
			requestMessage: "The Studio JSON import request failed.",
			responseMessage: "The Studio JSON import response is invalid.",
		}),
		exportJsonDirectoryFx: (projectId) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().exportJsonDirectoryFn(projectId),
				operation: "export-json-directory",
				parseFn: (value) => (value === null ? null : StudioSourceExportSchema.parse(value)),
				requestMessage: "The Studio JSON export request failed.",
				responseMessage: "The Studio JSON export response is invalid.",
			}),
	} satisfies StudioProjectTransfer.Service);
