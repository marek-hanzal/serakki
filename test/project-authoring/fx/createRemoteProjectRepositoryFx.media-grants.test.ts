// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createRepositoryFx } from "./createRemoteProjectRepositoryFx.test/storage";

it.effect(
	"signs imported media and its snapshot together but publishes JSON only after media settles",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const repository = yield* createRepositoryFx(fixture.files);
			yield* repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: editorTestPayload.config,
				resources: editorTestPayload.resources,
			});
			fixture.signingFetchFn.mockClear();
			fixture.dataFetchFn.mockClear();
			const sendFn = fixture.dataFetchFn.getMockImplementation();
			if (sendFn === undefined) throw new Error("Missing storage transport.");
			fixture.dataFetchFn.mockImplementation((input, init) => {
				const path = decodeURIComponent(new URL(String(input)).pathname).slice(
					"/user-files/alice/".length,
				);
				if (path.endsWith("/project.json")) {
					const root = path.slice(0, -"project.json".length);
					for (const resource of editorTestPayload.resources)
						expect(
							fixture.objects.get(`${root}${resource.type}/${resource.uid}.avif`)
								?.bytes,
						).toEqual(resource.bytes);
				}
				return sendFn(input, init);
			});
			yield* repository.awaitIdleFx;
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			const requests = RemoteFileRequestSchema.array().parse(
				JSON.parse(String(fixture.signingFetchFn.mock.calls[0]?.[1]?.body)),
			);
			const snapshot = requests.find(({ path }) => path.endsWith("/project.json"));
			if (snapshot === undefined) throw new Error("Missing snapshot grant.");
			const root = snapshot.path.slice(0, -"project.json".length);
			expect(requests).toEqual([
				...editorTestPayload.resources.map((resource) => ({
					action: "write",
					path: `${root}${resource.type}/${resource.uid}.avif`,
					size: resource.bytes.byteLength,
					contentType: "image/avif",
				})),
				{
					action: "write",
					path: snapshot.path,
					contentType: "application/json",
				},
			]);
			expect(
				fixture.dataFetchFn.mock.calls.map(([input, init]) => ({
					path: decodeURIComponent(new URL(String(input)).pathname).slice(
						"/user-files/alice/".length,
					),
					method: init?.method,
				})),
			).toEqual(
				requests.map(({ path }) => ({
					path,
					method: "PUT",
				})),
			);
		}),
);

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
