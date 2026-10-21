// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createRepositoryFx } from "./createRemoteProjectRepositoryFx.test/storage";

it.effect("does not publish the prefetched snapshot when a media PUT fails", () =>
	Effect.gen(function* () {
		const fixture = yield* createGameGrantFixtureFx();
		const repository = yield* createRepositoryFx(fixture.files);
		const project = yield* repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		});
		fixture.signingFetchFn.mockClear();
		fixture.dataFetchFn.mockClear();
		fixture.dataFetchFn.mockResolvedValueOnce(
			new Response(null, {
				status: 503,
			}),
		);
		expect((yield* Effect.result(repository.awaitIdleFx))._tag).toBe("Failure");
		expect(yield* repository.readPersistenceStatusFx(project.projectId)).toMatchObject({
			pending: true,
			error: expect.any(String),
		});
		expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
		expect(
			fixture.dataFetchFn.mock.calls.some(([input]) =>
				new URL(String(input)).pathname.endsWith("/project.json"),
			),
		).toBe(false);
		yield* repository.awaitIdleFx;
		expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
		expect(fixture.dataFetchFn.mock.calls.at(-1)?.[0]).toContain("/project.json?");
		expect(yield* repository.readPersistenceStatusFx(project.projectId)).toEqual({
			pending: false,
		});
	}),
);
