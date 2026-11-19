import { Effect } from "effect";

import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";
import { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";

/** Binds this host capability without resolving preload during construction. */
export const createElectronStudioProjectTransferFx = (
	readApiFn: () => Pick<SerakkiElectronApi.Api["studio"], "importJsonDirectoryFn">,
) =>
	Effect.succeed({
		importJsonDirectoryFx: invokeProjectTransportFx({
			callFn: () => readApiFn().importJsonDirectoryFn(),
			operation: "import-json-directory",
			parseFn: (value) => (value === null ? null : ProjectDescriptorSchema.parse(value)),
			requestMessage: "The Studio JSON import request failed.",
			responseMessage: "The Studio JSON import response is invalid.",
		}),
	} satisfies StudioProjectTransfer.Service);
