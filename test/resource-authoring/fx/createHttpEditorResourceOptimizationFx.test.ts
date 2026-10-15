import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpEditorResourceOptimizationFx } from "~/resource-authoring/fx/createHttpEditorResourceOptimizationFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";

it("correlates progress to the exact project and revision and releases the listener on rejection", async () => {
	const fixture = createProjectApiFixtureFn();
	const onProgressFn = vi.fn();
	const admission = Effect.runSync(createProjectWriteAdmissionFx);
	const optimizer = Effect.runSync(
		createHttpEditorResourceOptimizationFx(fixture.events).pipe(
			Effect.provideService(BackendConnection, fixture.connection),
			Effect.provideService(ProjectWriteAdmission, admission),
		),
	);
	const progress = {
		completedResourceCount: 1,
		phase: "optimizing" as const,
		totalResourceCount: 2,
	};
	const fetchFn = fixture.connection.fetchFn;
	vi.mocked(fetchFn).mockImplementationOnce(async () => {
		fixture.emitFn({
			type: "optimization-progress",
			projectId: "other",
			expectedRevision: 1,
			progress,
		});
		fixture.emitFn({
			type: "optimization-progress",
			projectId: "project-one",
			expectedRevision: 0,
			progress,
		});
		fixture.emitFn({
			type: "optimization-progress",
			projectId: "project-one",
			expectedRevision: 1,
			progress,
		});
		return Response.json({
			type: "failure",
			error: {
				operation: "optimize-resources",
				message: "Encoder failed.",
			},
		});
	});
	const failure = await Effect.runPromise(
		Effect.flip(
			optimizer.optimizeResourcesFx({
				expectedRevision: 1,
				projectId: "project-one",
				resourceUids: [
					"track",
				],
				type: "sfx",
				onProgressFn,
			}),
		),
	);
	expect(failure.message).toBe("Encoder failed.");
	expect(onProgressFn).toHaveBeenCalledExactlyOnceWith(progress);
	expect(fixture.listeners.size).toBe(0);
});
