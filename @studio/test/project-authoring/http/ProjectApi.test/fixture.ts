import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { Effect, Semaphore } from "effect";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { vi } from "vitest";

import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import type { BackendEventSchema } from "~studio/application-backend/schema/BackendEventSchema";
import type { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import {
	createStudioProjectIpcRepository,
	studioProjectIpcProject,
} from "~test/electron/studio-project/ipc/support/createStudioProjectIpcRepository";

export const createProjectApiFixtureFn = () => {
	const repository = createStudioProjectIpcRepository();
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
	const backend: ProjectBackend = {
		ownership: {
			type: "ready",
			repository,
		},
		diagnostics: {
			writeApplicationFx: vi.fn(() => Effect.void),
		},
		awaitIdleFx: vi.fn(() => Effect.void),
		sourceTransfers: Effect.runSync(Semaphore.make(1)),
		importResourcesFx: vi.fn(() =>
			Effect.succeed({
				project: studioProjectIpcProject,
				resourceUids: [
					7001,
				],
			}),
		),
		notifyProjectChangedFn: vi.fn(),
	};
	const app = createDataApiTestFn({
		projectBackend: backend,
		clientId: "client-one",
	});
	const connection: BackendConnection = {
		baseUrl: "/api",
		readyFx: Effect.void,
		fetchFn: vi.fn(async (input, init) =>
			app.fetch(
				new Request(
					input instanceof Request ? input : new URL(input, "http://localhost"),
					init,
				),
			),
		),
		localEvents: IdleBackendEvents,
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
