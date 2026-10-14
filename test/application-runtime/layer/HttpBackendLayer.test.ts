import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { HttpBackendLayer } from "~/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";

it("shares one HTTP connection and write authority while resolving media against that exact API", async () => {
	const fixture = createProjectApiFixtureFn();
	const registry = AtomRegistry.make();
	const runtime = ManagedRuntime.make(
		HttpBackendLayer.pipe(
			Layer.provideMerge(
				Layer.succeed(BackendConnection, {
					...fixture.connection,
					baseUrl: "http://127.0.0.1:33440/api",
				}),
			),
			Layer.provideMerge(Layer.succeed(AtomRegistry.AtomRegistry, registry)),
		),
	);
	try {
		const repository = runtime.runSync(ProjectRepository);
		const builds = runtime.runSync(EditorBuildRepository);
		const admission = runtime.runSync(ProjectWriteAdmission);
		const release = await runtime.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		try {
			const deleted = await runtime.runPromise(
				Effect.flip(repository.deleteProjectFx("project-one")),
			);
			const built = await runtime.runPromise(
				Effect.flip(
					builds.buildProjectFx({
						projectId: "project-one",
					}),
				),
			);
			expect(deleted.operation).toBe("delete-project");
			expect(built.operation).toBe("build-project");
			expect(fixture.connection.fetchFn).not.toHaveBeenCalled();
		} finally {
			await runtime.runPromise(release);
		}
		const url = await runtime.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const host = yield* ProjectResourceUrls;
					const session = yield* host.openSessionFx;
					return session.readUrlFn({
						projectId: "project-\ud800",
						resourceUid: "music-\udc00",
						version: "v1",
					});
				}),
			),
		);
		expect(url.startsWith("http://127.0.0.1:33440/api/")).toBe(true);
		const parsed = new URL(url);
		expect(JSON.parse(parsed.searchParams.get("projectId")!)).toBe("project-\ud800");
		expect(fixture.listeners.size).toBe(1);
	} finally {
		await runtime.dispose();
		registry.dispose();
	}
	expect(fixture.listeners.size).toBe(0);
});
