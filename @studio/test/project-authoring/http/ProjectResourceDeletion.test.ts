import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { createHttpProjectRepositoryFx } from "~studio/project-authoring/fx/createHttpProjectRepositoryFx";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { createProjectApiFixtureFn } from "./ProjectApi.test/fixture";

it("notifies one batch resource deletion through HTTP and sends no notification for a stale revision", async () => {
	const stored = Effect.runSync(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		stored.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: [
				...studioTestPayload.resources,
				...[
					701,
					702,
					703,
				].map((uid) => ({
					uid,
					type: "image" as const,
					bytes: createTestAvifBytes(),
				})),
			],
		}),
	);
	const fixture = createProjectApiFixtureFn();
	vi.mocked(fixture.repository.deleteResourcesFx).mockImplementation(stored.deleteResourcesFx);
	const repository = Effect.runSync(
		createHttpProjectRepositoryFx.pipe(
			Effect.provideService(BackendConnection, fixture.connection),
			Effect.provideService(
				ProjectWriteAdmission,
				Effect.runSync(createProjectWriteAdmissionFx),
			),
		),
	);
	const batch = await Effect.runPromise(
		repository.deleteResourcesFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			resourceUids: [
				701,
				702,
			],
		}),
	);
	expect(batch.resources.map(({ uid }) => uid)).toEqual(
		[
			...studioTestPayload.resources.map(({ uid }) => uid),
			703,
		].toSorted((a, b) => a - b),
	);
	expect(fixture.backend.notifyProjectChangedFn).toHaveBeenCalledExactlyOnceWith(
		project.projectId,
		"client-one",
		fixture.client.generation,
	);
	const stale = await Effect.runPromise(
		Effect.flip(
			repository.deleteResourcesFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUids: [
					703,
				],
			}),
		),
	);
	expect(stale.reason).toBe("revision-conflict");
	expect(fixture.backend.notifyProjectChangedFn).toHaveBeenCalledTimes(1);
});
