import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpStudioBuildRepositoryFx } from "~/studio-build/fx/createHttpStudioBuildRepositoryFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";

const diagnostic = {
	code: DiagnosticCodeEnumSchema.enum.ResourceMissing,
	severity: "error" as const,
	message: "Referenced resource is missing.",
	path: [
		"items",
		"water",
		"artwork",
		"default",
		0,
	],
	source: "items/water.json",
	resourceUid: "item-water",
};

it("retains structured Build diagnostics through HTTP failure transport", async () => {
	const fixture = createProjectApiFixtureFn();
	const connection = {
		...fixture.connection,
		fetchFn: async () =>
			Response.json({
				type: "failure",
				error: {
					operation: "build-project",
					message: "Build rejected.",
					diagnostics: [
						diagnostic,
					],
				},
			}),
	};
	const repository = Effect.runSync(
		createHttpStudioBuildRepositoryFx.pipe(
			Effect.provideService(BackendConnection, connection),
			Effect.provideService(
				ProjectWriteAdmission,
				Effect.runSync(createProjectWriteAdmissionFx),
			),
		),
	);
	const failure = await Effect.runPromise(
		Effect.flip(
			repository.buildProjectFx({
				projectId: "project-one",
			}),
		),
	);
	expect(failure).toMatchObject({
		diagnostics: [
			diagnostic,
		],
	});
});
