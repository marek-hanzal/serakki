import { Effect } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { StudioProjectDirectoryHost } from "~/project-authoring/service/StudioProjectDirectoryHost";

/** Binds this host capability without resolving preload during construction. */
export const createElectronStudioProjectDirectoryHostFx = (
	readApiFn: () => Pick<SerakkiElectronApi.Api["studio"], "openProjectDirectoryFn">,
) =>
	Effect.succeed({
		openProjectDirectoryFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().openProjectDirectoryFn(root),
				operation: "open-project-directory",
				parseFn: () => undefined,
				requestMessage: "The invalid Studio project folder request failed.",
				responseMessage: "The invalid Studio project folder response is invalid.",
			}),
	} satisfies StudioProjectDirectoryHost);
