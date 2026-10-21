import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { createRemoteProjectRepositoryFx } from "~/project-authoring/fx/createRemoteProjectRepositoryFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createBrowserStudioResourceFilesFx } from "~/resource-authoring/fx/createBrowserStudioResourceFilesFx";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

const project: ProjectPayloadSchema.Type = {
	projectId: studioTestConfig.meta.id,
	title: studioTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 7,
	config: prepareGameConfigFn(studioTestConfig),
	resources: [],
};

const fixtureFn = () => {
	const saved = {
		...project,
		revision: 8,
	};
	const repository = {
		readProjectFx: vi.fn(() => Effect.succeed(project)),
		upsertResourceSourcesFx: vi.fn<
			createRemoteProjectRepositoryFx.Repository["upsertResourceSourcesFx"]
		>(() => Effect.succeed(saved)),
	};
	return {
		repository,
		saved,
		files: Effect.runSync(createBrowserStudioResourceFilesFx(repository)),
	};
};

it("commits prepared browser audio with one revision and the same byte-backed resource identity", async () => {
	const fixture = fixtureFn();
	const bytes = Uint8Array.from(createTestOggOpusBytesFn());
	const result = await Effect.runPromise(
		fixture.files.importResourcesFx({
			projectId: project.projectId,
			type: "sfx",
			files: [
				new File(
					[
						bytes,
					],
					"soft_bell.ogg",
					{
						type: "audio/ogg; codecs=opus",
					},
				),
			],
		}),
	);
	expect(fixture.repository.readProjectFx).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect(fixture.repository.upsertResourceSourcesFx).toHaveBeenCalledOnce();
	const request = fixture.repository.upsertResourceSourcesFx.mock.calls[0]?.[0];
	const uid = result.resourceUids[0];
	expect(uid).toEqual(expect.any(String));
	expect(result.resourceUids).toHaveLength(1);
	expect(request).toEqual({
		projectId: project.projectId,
		expectedRevision: 7,
		resources: [
			{
				resource: {
					uid,
					type: "sfx",
					title: "Soft Bell",
					size: bytes.byteLength,
					version: "pending",
				},
				source: {
					resource: {
						uid,
						type: "sfx",
						bytes,
					},
				},
			},
		],
	});
	expect(result.project).toBe(fixture.saved);
});

it("rejects a browser batch containing unconverted audio before any repository write", async () => {
	const fixture = fixtureFn();
	await expect(
		Effect.runPromise(
			fixture.files.importResourcesFx({
				projectId: project.projectId,
				type: "music",
				files: [
					new File(
						[
							Uint8Array.from(createTestOggOpusBytesFn()),
						],
						"prepared.ogg",
					),
					new File(
						[
							"ID3 incomplete input",
						],
						"unconverted.mp3",
					),
				],
			}),
		),
	).rejects.toMatchObject({
		operation: "upsert-resource",
		message: expect.stringContaining("in the Studio before upload"),
	});
	expect(fixture.repository.readProjectFx).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect(fixture.repository.upsertResourceSourcesFx).not.toHaveBeenCalled();
});
