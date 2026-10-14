import { Effect } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { EditorProjectDirectoryHost } from "~/project-authoring/service/EditorProjectDirectoryHost";

/** Binds this host capability without resolving preload during construction. */
export const createElectronEditorProjectDirectoryHostFx = (
	readApiFn: () => Pick<SerakkiElectronApi.Api["editor"], "openProjectDirectoryFn">,
) =>
	Effect.succeed({
		openProjectDirectoryFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().openProjectDirectoryFn(root),
				operation: "open-project-directory",
				parseFn: () => undefined,
				requestMessage: "The invalid Editor project folder request failed.",
				responseMessage: "The invalid Editor project folder response is invalid.",
			}),
	} satisfies EditorProjectDirectoryHost);
