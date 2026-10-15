import { projectBuildFn } from "~/project-authoring/serverfn/ProjectServerFns";
import { projectBuildVersionFn } from "~/project-authoring/serverfn/ProjectServerFns";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { Effect } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { EditorBuildRepositoryService } from "~/editor-build/service/EditorBuildRepository";
import { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
/** Creates the HTTP capability for exact revision-pinned Editor Build operations. */
export const createHttpEditorBuildRepositoryFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const admission = yield* ProjectWriteAdmission;
	return {
		saveBuildVersionFx: (request) =>
			admission.admitWriteFx(
				"save-build-version",
				invokeProjectTransportFx({
					callFn: () =>
						projectBuildVersionFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					operation: "save-build-version",
					parseFn: (value) => VersionPartsSchema.parse(value),
					readyFx: connection.readyFx,
					requestMessage: "The editor HTTP request failed.",
					responseMessage: "The editor HTTP response is invalid.",
				}),
			),
		buildProjectFx: (request) =>
			admission.admitWriteFx(
				"build-project",
				invokeProjectTransportFx({
					callFn: () =>
						projectBuildFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					operation: "build-project",
					parseFn: (value) => EditorProjectBuildSchema.parse(value),
					readyFx: connection.readyFx,
					requestMessage: "The editor HTTP request failed.",
					responseMessage: "The editor HTTP response is invalid.",
				}),
			),
	} satisfies EditorBuildRepositoryService;
});
