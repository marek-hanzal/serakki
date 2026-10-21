import { projectBuildFn } from "~/project-authoring/serverfn/projectBuildFn";
import { projectBuildVersionFn } from "~/project-authoring/serverfn/projectBuildVersionFn";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { Effect } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

/** Creates the HTTP capability for exact revision-pinned Studio Build operations. */
export const createHttpStudioBuildRepositoryFx = Effect.gen(function* () {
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
					requestMessage: "The Studio HTTP request failed.",
					responseMessage: "The Studio HTTP response is invalid.",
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
					parseFn: (value) => StudioProjectBuildSchema.parse(value),
					readyFx: connection.readyFx,
					requestMessage: "The Studio HTTP request failed.",
					responseMessage: "The Studio HTTP response is invalid.",
				}),
			),
	} satisfies StudioBuildRepository.Service;
});
