import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStudioBoardGameFx } from "~studio/studio-board/fx/createStudioBoardGameFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import {
	StudioTestUids as U,
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

const project: ProjectPayloadSchema.Type = {
	projectId: "studio-board",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 7,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
};

let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("Studio Board createStudioBoardGameFx", () => {
	it("owns one fresh revision-pinned game and discards it without package persistence", async () => {
		const write = vi.fn<(record: DiagnosticRecordSchema.Type) => Promise<void>>(() =>
			Promise.resolve(),
		);
		const writeIncident = vi.fn(() => Promise.resolve());
		vi.stubGlobal("window", {
			serakkiStudio: {
				diagnostics: {
					writeFn: write,
				},
				incident: {
					writeFn: writeIncident,
				},
			},
		});
		const game = await Effect.runPromise(
			createStudioBoardGameFx({
				project,
				startPaused: false,
			}).pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		);

		expect(game.projectId).toBe(project.projectId);
		expect(game.projectRevision).toBe(project.revision);

		expect(game.getStatusFn().lifecycle).toBe("prepared");
		await game.requestFn({
			op: "session.activate",
			payload: {},
		});
		await game.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: U.water,
				origin: {
					space: game.getStatusFn().currentSpace,
					position: {
						x: 1,
						y: 0,
					},
				},
			},
		});
		const instances = await game.requestFn({
			op: "studio.instances",
			payload: {},
		});
		expect(instances.value.instances).toHaveLength(2);
		expect(write.mock.calls.map(([record]) => record)).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					event: "session-started",
					sessionId: game.diagnosticSessionId,
					data: expect.objectContaining({
						projectId: project.projectId,
						projectRevision: 7,
					}),
				}),
			]),
		);
		game.failStopFn("presentation", new Error("Board presentation failed"));
		expect(writeIncident).not.toHaveBeenCalled();

		await Effect.runPromise(game.disposeFx);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "session-ended",
			sessionId: game.diagnosticSessionId,
		});
		expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow("unavailable");
		expect(game.getStatusFn().lifecycle).toBe("closed");
		await expect(
			game.requestFn({
				op: "board.read",
				payload: {},
			}),
		).rejects.toMatchObject({
			code: "outcome-unknown",
		});
	});
});
