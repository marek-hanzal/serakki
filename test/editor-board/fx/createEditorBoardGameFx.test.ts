import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readProjectResourceUrlFn } from "~/project-resource/fn/readProjectResourceUrlFn";

import { createEditorBoardGameFx } from "~/editor-board/fx/createEditorBoardGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

const project: ProjectPayloadSchema.Type = {
	projectId: "editor-board",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 7,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
};

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("Editor Board createEditorBoardGameFx", () => {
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
		const createObjectUrl = vi
			.spyOn(URL, "createObjectURL")
			.mockReturnValueOnce("blob:editor-hero")
			.mockReturnValueOnce("blob:editor-water");
		const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL");
		const game = await Effect.runPromise(
			createEditorBoardGameFx({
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
		expect(game.getSnapshotFn().cheats).toEqual({
			enabled: true,
			everEnabled: true,
			speedUpGameplay: false,
		});
		expect(game.getSnapshotFn().items).toEqual([
			expect.objectContaining({
				item: expect.objectContaining({
					uid: "water",
				}),
			}),
		]);
		expect(game.getResourceUrlFn("item-water")).toBe(
			readProjectResourceUrlFn({
				apiBaseUrl: "http://localhost/api",
				projectId: project.projectId,
				resourceUid: "item-water",
				version: "1",
			}),
		);
		expect(createObjectUrl).not.toHaveBeenCalled();
		expect("directory" in game).toBe(false);
		expect("saveKey" in game).toBe(false);

		await game.runFn(
			spawnItemFx({
				id: "runtime:ephemeral",
				itemUid: "water",
				location: {
					scope: "board",
					space: 1,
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
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		expect(() => game.getResourceUrlFn("item-water")).toThrow("unavailable");
		await expect(
			game.runFn(
				spawnItemFx({
					id: "runtime:after-dispose",
					itemUid: "water",
					location: {
						scope: "board",
						space: 1,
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
