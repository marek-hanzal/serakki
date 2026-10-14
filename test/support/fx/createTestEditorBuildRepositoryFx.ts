import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { Effect } from "effect";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";

import type { EditorBuildRepositoryService } from "~/editor-build/service/EditorBuildRepository";
import { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

/** Creates the Electron-backed proxy for exact revision-pinned Editor Build operations. */
export const createTestEditorBuildRepositoryFx = Effect.fn("createTestEditorBuildRepositoryFx")(
	function* (
		readApiFn: () => Pick<
			TestRendererApi.Api["editor"],
			"saveBuildVersionFn" | "buildProjectFn"
		>,
	) {
		const admission = yield* ProjectWriteAdmission;
		return {
			saveBuildVersionFx: (request) =>
				admission.admitWriteFx(
					"save-build-version",
					invokeProjectTransportFx({
						callFn: () => readApiFn().saveBuildVersionFn(request),
						operation: "save-build-version",
						parseFn: (value) => VersionPartsSchema.parse(value),
						requestMessage: "The editor IPC request failed.",
						responseMessage: "The editor IPC response is invalid.",
					}),
				),
			buildProjectFx: (request) =>
				admission.admitWriteFx(
					"build-project",
					invokeProjectTransportFx({
						callFn: () => readApiFn().buildProjectFn(request),
						operation: "build-project",
						parseFn: (value) => EditorProjectBuildSchema.parse(value),
						requestMessage: "The editor IPC request failed.",
						responseMessage: "The editor IPC response is invalid.",
					}),
				),
		} satisfies EditorBuildRepositoryService;
	},
);
