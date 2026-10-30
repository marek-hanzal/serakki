import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createStudioBoardGameFx } from "~/studio-board/fx/createStudioBoardGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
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

afterEach(() => {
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
			serakki: {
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
			}).pipe(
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

		await game.runFn(
			spawnItemFx({
				id: "runtime:ephemeral",
				itemUid: "water",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			}),
		);
		expect(game.getSnapshotFn().items).toHaveLength(2);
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
				expect.objectContaining({
					event: "runtime-committed",
					sessionId: game.diagnosticSessionId,
				}),
			]),
		);
		game.failStopFn("presentation", new Error("Board presentation failed"));
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "session-failed",
			sessionId: game.diagnosticSessionId,
		});
		expect(writeIncident).not.toHaveBeenCalled();

		await Effect.runPromise(game.disposeFx);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "session-ended",
			sessionId: game.diagnosticSessionId,
		});
		expect(() => game.getResourceUrlFn("item-water")).toThrow("unavailable");
		await expect(
			game.runFn(
				spawnItemFx({
					id: "runtime:after-dispose",
					itemUid: "water",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			),
		).rejects.toThrow("disposed");
	});
});
