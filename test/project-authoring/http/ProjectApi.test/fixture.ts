import { Effect, Semaphore } from "effect";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import type { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import {
	createEditorProjectIpcRepository,
	editorProjectIpcProject,
} from "~test/electron/editor-project/ipc/support/createEditorProjectIpcRepository";

export const createProjectApiFixtureFn = (unavailableMessage?: string) => {
	const repository = createEditorProjectIpcRepository();
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
	const backend: ProjectBackend = {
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
	const app = createDataApiTestFn({
		projectBackend: backend,
		clientId: "client-one",
	});
	const connection: BackendConnection = {
		baseUrl: "/api",
		clientId: "client-one",
		readyFx: Effect.void,
		fetchFn: vi.fn(async (input, init) =>
			app.fetch(
				new Request(
					input instanceof Request ? input : new URL(input, "http://localhost"),
					init,
				),
			),
		),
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
		client: app.client,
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
