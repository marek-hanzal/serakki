import { Effect } from "effect";
import { z } from "zod";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { EditorBuildExportService } from "~/editor-build/service/EditorBuildExport";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

/** Binds the privileged save dialog to an explicit, late-resolved native transport. */
export const createElectronEditorBuildExportFx = Effect.fn("createElectronEditorBuildExportFx")(
	(readApiFn: () => Pick<SerakkiElectronApi.Api["editor"], "saveProjectBuildFn">) =>
		Effect.succeed<EditorBuildExportService>({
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
					requestMessage: "The Editor build save request failed.",
					responseMessage: "The Editor build save response is invalid.",
				}),
		}),
);
