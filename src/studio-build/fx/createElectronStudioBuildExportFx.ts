import { Effect } from "effect";
import { z } from "zod";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { StudioBuildExport } from "~/studio-build/service/StudioBuildExport";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

/** Binds the privileged save dialog to an explicit, late-resolved native transport. */
export const createElectronStudioBuildExportFx = Effect.fn("createElectronStudioBuildExportFx")(
	(readApiFn: () => Pick<SerakkiElectronApi.Api["studio"], "saveProjectBuildFn">) =>
		Effect.succeed<StudioBuildExport.Service>({
			saveArtifactFx: (artifact) =>
				invokeProjectTransportFx({
					callFn: () =>
						readApiFn().saveProjectBuildFn({
							projectId: artifact.projectId,
							expectedRevision: artifact.revision,
							contentHash: artifact.contentHash,
						}),
					operation: "save-project-build",
					parseFn: (value) => z.boolean().parse(value),
					requestMessage: "The Studio build save request failed.",
					responseMessage: "The Studio build save response is invalid.",
				}),
		}),
);
