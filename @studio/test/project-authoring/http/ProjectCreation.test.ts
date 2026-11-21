import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import { createHttpProjectRepositoryFx } from "~studio/project-authoring/fx/createHttpProjectRepositoryFx";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import { createProjectApiFixtureFn } from "./ProjectApi.test/fixture";

it("persists the supplied project and exact binary identities through Start transport without creating a second fresh project", async () => {
	const stored = Effect.runSync(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const fixture = createProjectApiFixtureFn();
	vi.mocked(fixture.repository.createProjectFx).mockImplementation(stored.createProjectFx);
	vi.mocked(fixture.repository.readProjectFx).mockImplementation(stored.readProjectFx);
	const repository = Effect.runSync(
		createHttpProjectRepositoryFx.pipe(
			Effect.provideService(BackendConnection, fixture.connection),
			Effect.provideService(
				ProjectWriteAdmission,
				Effect.runSync(createProjectWriteAdmissionFx),
			),
		),
	);
	const heroUid = 0xffff_fffe;
	const creation = {
		version: {
			major: 3,
			minor: 7,
			suffix: "authored",
		},
		config: GameConfigSchema.parse({
			...studioTestPayload.config,
			meta: {
				...studioTestPayload.config.meta,
				id: "created-\udc00/日本",
				title: "Prepared project",
				defaultSpaceSize: {
					width: 7,
					height: 5,
				},
			},
			resources: {
				hero: heroUid,
			},
		}),
		resources: [
			{
				uid: heroUid,
				type: "image",
				bytes: Uint8Array.from([
					99,
					0,
					255,
					13,
					10,
					128,
					88,
				]).subarray(1, 6),
			},
			{
				uid: U.waterArtwork,
				type: "artwork",
				bytes: Uint8Array.from([
					13,
					128,
					0,
					255,
				]),
			},
		] satisfies ReadonlyArray<ResourceSchema.Type>,
	};
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	expect(project.projectId).toBe(creation.config.meta.id);
	expect(project.version).toEqual(creation.version);
	expect(serializeGameConfigFn(project.config)).toEqual(creation.config);
	expect(
		project.resources.map(({ uid, type, size }) => ({
			uid,
			type,
			size,
		})),
	).toEqual(
		creation.resources
			.toSorted((a, b) => a.uid - b.uid)
			.map(({ uid, type, bytes }) => ({
				uid,
				type,
				size: bytes.byteLength,
			})),
	);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	await Effect.runPromise(repository.awaitProjectIdleFx(project.projectId));
	await Effect.runPromise(repository.awaitIdleFx);
	expect(vi.mocked(fixture.backend.awaitIdleFx).mock.calls).toEqual([
		[
			project.projectId,
		],
		[
			undefined,
		],
	]);
	expect(
		stored.readResourcesFn().map(({ identity, source }) => ({
			projectId: identity.projectId,
			source,
		})),
	).toEqual(
		creation.resources
			.toSorted((a, b) => a.uid - b.uid)
			.map((resource) => ({
				projectId: project.projectId,
				source: {
					resource,
				},
			})),
	);
	expect(await Effect.runPromise(stored.listProjectsFx)).toHaveLength(1);
	expect(fixture.backend.notifyProjectChangedFn).toHaveBeenCalledExactlyOnceWith(
		project.projectId,
		"client-one",
		fixture.client.generation,
	);
});
