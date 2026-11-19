import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { Effect } from "effect";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";

import type { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";

/** Creates the Electron-backed proxy for exact revision-pinned Studio Build operations. */
export const createTestStudioBuildRepositoryFx = Effect.fn("createTestStudioBuildRepositoryFx")(
	function* (
		readApiFn: () => Pick<
			TestRendererApi.Api["studio"],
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
						requestMessage: "The Studio IPC request failed.",
						responseMessage: "The Studio IPC response is invalid.",
					}),
				),
			buildProjectFx: (request) =>
				admission.admitWriteFx(
					"build-project",
					invokeProjectTransportFx({
						callFn: () => readApiFn().buildProjectFn(request),
						operation: "build-project",
						parseFn: (value) => StudioProjectBuildSchema.parse(value),
						requestMessage: "The Studio IPC request failed.",
						responseMessage: "The Studio IPC response is invalid.",
					}),
				),
		} satisfies StudioBuildRepository.Service;
	},
);
