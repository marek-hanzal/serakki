import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect, Layer, ManagedRuntime, Option } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { HttpBackendLayer } from "~/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";

const DiagnosticsLayer = Layer.mergeAll(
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
			Layer.provideMerge(DiagnosticsLayer),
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
		expect(Option.isNone(runtime.runSync(Effect.serviceOption(EditorBuildRepository)))).toBe(
			true,
		);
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
					const session = yield* host.openSessionFx;
					return session.readUrlFn({
						projectId: "project-\ud800",
						resourceUid: "music-\udc00",
						version: "v1",
					});
				}),
			),
		);
		if (typeof url !== "string") throw new Error("Desktop must retain its native media URL.");
		expect(url.startsWith("http://127.0.0.1:33440/api/")).toBe(true);
		const parsed = new URL(url);
		expect(JSON.parse(parsed.searchParams.get("projectId")!)).toBe("project-\ud800");
		expect(fixture.listeners.size).toBe(0);
		expect(Option.isNone(runtime.runSync(Effect.serviceOption(EditorMcp)))).toBe(true);
		expect(
			Option.isNone(runtime.runSync(Effect.serviceOption(EditorResourceOptimization))),
		).toBe(true);
		expect(runtime.runSync(EditorProjectHost).subscribeProjectChangesFx).toBeUndefined();
	} finally {
		await runtime.dispose();
		registry.dispose();
	}
	expect(fixture.listeners.size).toBe(0);
});

it("adds desktop MCP and optimization only with the local event port and releases its listeners", async () => {
	const fixture = createProjectApiFixtureFn();
	const registry = AtomRegistry.make();
	const runtime = ManagedRuntime.make(
		HttpBackendLayer.pipe(
			Layer.provideMerge(DiagnosticsLayer),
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
		expect(Option.isSome(await runtime.runPromise(Effect.serviceOption(EditorMcp)))).toBe(true);
		expect(
			Option.isSome(runtime.runSync(Effect.serviceOption(EditorResourceOptimization))),
		).toBe(true);
		expect(runtime.runSync(EditorProjectHost).subscribeProjectChangesFx).toBeTypeOf("function");
		expect(fixture.listeners.size).toBe(1);
	} finally {
		await runtime.dispose();
		registry.dispose();
	}
	expect(fixture.listeners.size).toBe(0);
});
