import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect, Layer, ManagedRuntime, Option } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { HttpBackendLayer } from "~studio/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";

const HostLayer = Layer.mergeAll(
	Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(GameIncidentStorage, {
		writeFx: () => Effect.void,
	}),
);

it("shares one HTTP connection and write authority while resolving media against that exact API", async () => {
	const fixture = createProjectApiFixtureFn();
	const registry = AtomRegistry.make();
	const runtime = ManagedRuntime.make(
		HttpBackendLayer.pipe(
			Layer.provideMerge(HostLayer),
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
		const admission = runtime.runSync(ProjectWriteAdmission);
		const release = await runtime.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		try {
			const deleted = await runtime.runPromise(
				Effect.flip(repository.deleteProjectFx("project-one")),
			);

			expect(deleted.operation).toBe("delete-project");
			expect(fixture.connection.fetchFn).not.toHaveBeenCalled();
		} finally {
			await runtime.runPromise(release);
		}
		const url = await runtime.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const host = yield* ProjectResourceUrls;
					const session = yield* host.openSessionFx("project-\ud800");
					return session.readUrlFn({
						projectId: "project-\ud800",
						resourceUid: 7001,
						version: "v1",
					});
				}),
			),
		);
		if (typeof url !== "string") throw new Error("Desktop must retain its native media URL.");
		expect(url.startsWith("http://127.0.0.1:33440/api/")).toBe(true);
		const parsed = new URL(url);
		expect(JSON.parse(parsed.searchParams.get("projectId")!)).toBe("project-\ud800");
		expect(JSON.parse(parsed.searchParams.get("resourceUid")!)).toBe(7001);
	} finally {
		await runtime.dispose();
		registry.dispose();
	}
});

it("binds desktop MCP to the local event port and releases its listeners", async () => {
	const fixture = createProjectApiFixtureFn();
	const registry = AtomRegistry.make();
	const runtime = ManagedRuntime.make(
		HttpBackendLayer.pipe(
			Layer.provideMerge(HostLayer),
			Layer.provideMerge(
				Layer.succeed(BackendConnection, {
					...fixture.connection,
					localEvents: fixture.events,
				}),
			),
			Layer.provideMerge(Layer.succeed(AtomRegistry.AtomRegistry, registry)),
		),
	);
	try {
		expect(Option.isSome(await runtime.runPromise(Effect.serviceOption(StudioMcp)))).toBe(true);
		expect(fixture.listeners.size).toBe(1);
	} finally {
		await runtime.dispose();
		registry.dispose();
	}
	expect(fixture.listeners.size).toBe(0);
});
