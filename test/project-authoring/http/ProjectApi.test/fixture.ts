import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Semaphore } from "effect";
import { Hono } from "hono";
import { vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import { ProjectApi } from "~/project-authoring/http/ProjectApi";
import {
	createEditorProjectIpcRepository,
	editorProjectIpcProject,
} from "~test/electron/editor-project/ipc/support/createEditorProjectIpcRepository";

export const createProjectApiFixtureFn = (unavailableMessage?: string) => {
	const repository = createEditorProjectIpcRepository();
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
	const backend: ProjectApi.Backend = {
		ownership:
			unavailableMessage === undefined
				? {
						type: "ready",
						repository,
					}
				: {
						type: "unavailable",
						message: unavailableMessage,
					},
		diagnostics: {
			writeApplicationFx: vi.fn(() => Effect.void),
		},
		runPromiseFn: (effect) =>
			Effect.runPromise(effect.pipe(Effect.provide(NodeServices.layer))),
		awaitIdleFx: Effect.void,
		sourceTransfers: Effect.runSync(Semaphore.make(1)),
		importResourcesFx: vi.fn(() =>
			Effect.succeed({
				project: editorProjectIpcProject,
				resourceUids: [
					"imported",
				],
			}),
		),
		notifyProjectChangedFn: vi.fn(),
		publishOptimizationProgressFn: vi.fn((_clientId, progress) => {
			for (const listenerFn of listeners)
				listenerFn({
					type: "optimization-progress",
					projectId: progress.projectId,
					expectedRevision: progress.expectedRevision,
					progress: {
						completedResourceCount: progress.completedResourceCount,
						phase: progress.phase,
						totalResourceCount: progress.totalResourceCount,
					},
				});
		}),
	};
	const app = new Hono<ProjectApi.Env>()
		.use("*", async (c, next) => {
			c.set("projectBackend", backend);
			c.set("clientId", "client-one");
			c.set("clientGeneration", "generation-one");
			await next();
		})
		.route("/api/projects", ProjectApi);
	const connection: BackendConnection = {
		baseUrl: "http://localhost/api",
		clientId: "client-one",
		readyFx: Effect.void,
		fetchFn: vi.fn(async (input, init) => app.fetch(new Request(input, init))),
		subscribeSessionReplacedFn: () => () => {},
	};
	const events: BackendConnection.LocalEvents = {
		readyFx: Effect.void,
		fetchFn: connection.fetchFn,
		subscribeFn: vi.fn((listenerFn) => {
			listeners.add(listenerFn);
			return () => listeners.delete(listenerFn);
		}),
	};
	return {
		backend,
		connection,
		events,
		repository,
		app,
		emitFn: (event: BackendEventSchema.Type) => {
			for (const listenerFn of listeners) listenerFn(event);
		},
		listeners,
	};
};
