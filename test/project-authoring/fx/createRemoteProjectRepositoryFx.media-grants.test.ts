// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { createRepositoryFx } from "./createRemoteProjectRepositoryFx.test/storage";

it.effect(
	"retains a confirmed source when its pack PUT fails and retries before publishing the snapshot",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const repository = yield* createRepositoryFx(fixture.files);
			const project = yield* repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: studioTestPayload.config,
				resources: studioTestPayload.resources,
			});
			fixture.signingFetchFn.mockClear();
			fixture.dataFetchFn.mockClear();
			fixture.dataFetchFn.mockResolvedValueOnce(new Response(null));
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
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			const sourcePath = new URL(String(fixture.dataFetchFn.mock.calls[0]?.[0])).pathname;
			expect(new URL(String(fixture.dataFetchFn.mock.calls[1]?.[0])).pathname).toContain(
				".pack.avif",
			);
			expect(
				fixture.dataFetchFn.mock.calls.some(([input]) =>
					new URL(String(input)).pathname.endsWith("/project.json"),
				),
			).toBe(false);
			yield* repository.awaitIdleFx;
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(5);
			expect(
				fixture.dataFetchFn.mock.calls.filter(
					([input]) => new URL(String(input)).pathname === sourcePath,
				),
			).toHaveLength(1);
			expect(fixture.dataFetchFn.mock.calls.at(-1)?.[0]).toContain("/project.json?");
			expect(yield* repository.readPersistenceStatusFx(project.projectId)).toEqual({
				pending: false,
			});
		}),
);
