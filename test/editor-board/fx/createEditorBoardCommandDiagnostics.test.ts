import { Effect, Fiber, SubscriptionRef } from "effect";
import { expect, it } from "@effect/vitest";
import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createElectronProjectResourceUrlsFx } from "~/project-resource/fx/createElectronProjectResourceUrlsFx";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { Project } from "~/project-authoring/type/Project";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

it.effect(
	"records the interrupted native step without a false completion and isolates progress observer defects",
	() =>
		Effect.gen(function* () {
			const records: DiagnosticRecord[] = [];
			const owner = yield* createEditorBoardGameResourceFx().pipe(
				Effect.provideService(
					ProjectResourceUrls,
					yield* createElectronProjectResourceUrlsFx(),
				),
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: (record) =>
						Effect.sync(() => {
							records.push(record);
						}).pipe(
							Effect.andThen(
								record.event === "board-command-step" &&
									record.data?.commandId === "manual"
									? Effect.die("Observer defect")
									: Effect.void,
							),
						),
					openDirectoryFx: Effect.void,
					exportFx: Effect.succeed(false),
				}),
			);
			const project: Project = {
				projectId: "diagnostic-board",
				title: "Diagnostic Board",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
				revision: 1,
				config: prepareGameConfigFn(editorTestPayload.config),
				resources: editorTestResources,
			};
			yield* owner.syncFx(project);
			const state = yield* SubscriptionRef.get(owner.state);
			if (state.type !== "ready") throw new Error("Board unavailable");
			const unregisterFn = owner.registerSceneCaptureFn(state.resource.game, Effect.never);
			const fiber = yield* Effect.forkChild(
				owner.runCommandsFx(
					project,
					[
						{
							id: "manual",
							type: "mode",
							data: {
								mode: "manual",
							},
						},
						{
							id: "image",
							type: "screenshot",
						},
						{
							id: "must-not-run",
							type: "reset",
						},
					],
					"native-request",
				),
			);
			yield* Effect.yieldNow;
			expect(
				records
					.filter((record) => record.event === "board-command-step")
					.map((record) => record.data),
			).toEqual([
				{
					requestId: "native-request",
					commandId: "manual",
					commandIdTruncated: false,
					commandType: "mode",
					index: 0,
					status: "started",
				},
				{
					requestId: "native-request",
					commandId: "manual",
					commandIdTruncated: false,
					commandType: "mode",
					index: 0,
					status: "success",
				},
				{
					requestId: "native-request",
					commandId: "image",
					commandIdTruncated: false,
					commandType: "screenshot",
					index: 1,
					status: "started",
				},
			]);
			yield* Fiber.interrupt(fiber);
			expect(
				records.filter((record) => record.event === "board-command-step").at(-1)?.data,
			).toMatchObject({
				requestId: "native-request",
				commandId: "image",
				commandIdTruncated: false,
				status: "interrupted",
			});
			expect(
				records
					.filter((record) => record.event === "board-command-step")
					.every(
						(record) => record.sessionId === state.resource.game.diagnosticSessionId,
					),
			).toBe(true);
			expect(records.some((record) => record.event === "board-command-batch-completed")).toBe(
				false,
			);
			expect(records.some((record) => record.data?.commandId === "must-not-run")).toBe(false);
			unregisterFn();
			yield* owner.shutdownFx;
		}),
);
