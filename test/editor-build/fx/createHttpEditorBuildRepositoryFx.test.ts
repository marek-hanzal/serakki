import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpEditorBuildRepositoryFx } from "~/editor-build/fx/createHttpEditorBuildRepositoryFx";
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

it("retains structured Build diagnostics and rejects malformed diagnostic payloads", async () => {
	const fixture = createProjectApiFixtureFn();
	const admission = Effect.runSync(createProjectWriteAdmissionFx);
	for (const diagnostics of [
		[
			diagnostic,
		],
		[
			"not-a-diagnostic",
		],
	]) {
		const connection = {
			...fixture.connection,
			fetchFn: async () =>
				Response.json({
					type: "failure",
					error: {
						operation: "build-project",
						message: "Build rejected.",
						diagnostics,
					},
				}),
		};
		const repository = Effect.runSync(
			createHttpEditorBuildRepositoryFx.pipe(
				Effect.provideService(BackendConnection, connection),
				Effect.provideService(ProjectWriteAdmission, admission),
			),
		);
		const failure = await Effect.runPromise(
			Effect.flip(
				repository.buildProjectFx({
					projectId: "project-one",
				}),
			),
		);
		if (diagnostics[0] === diagnostic)
			expect(failure).toMatchObject({
				diagnostics: [
					diagnostic,
				],
			});
		else
			expect(failure).toMatchObject({
				operation: "build-project",
				message: "The editor HTTP response is invalid.",
			});
	}
});
