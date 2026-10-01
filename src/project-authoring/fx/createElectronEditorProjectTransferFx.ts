import { Effect } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { EditorSourceExportSchema } from "~/project-authoring/schema/EditorSourceExportSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";

/** Binds this host capability without resolving preload during construction. */
export const createElectronEditorProjectTransferFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["editor"],
		"importJsonDirectoryFn" | "importInstalledSerapackFn" | "exportJsonDirectoryFn"
	>,
) =>
	Effect.succeed({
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
	} satisfies EditorProjectTransfer.Service);
