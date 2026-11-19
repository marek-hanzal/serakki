import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Deferred, Effect, Fiber, SubscriptionRef } from "effect";
import { expect, it } from "@effect/vitest";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

import { afterEach, vi } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";

afterEach(() => vi.unstubAllGlobals());

it.effect(
	"records the interrupted native step without a false completion and isolates progress observer defects",
	() =>
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const captureEntered = yield* Deferred.make<void>();
			const records: DiagnosticRecordSchema.Type[] = [];
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					yield* createHttpProjectResourceUrlsFx({
						baseUrl: "http://localhost/api",
					}),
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
				}),
			);
			const project: ProjectPayloadSchema.Type = {
				projectId: "diagnostic-board",
				title: "Diagnostic Board",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
				revision: 1,
				config: prepareGameConfigFn(studioTestPayload.config),
				resources: studioTestResources,
			};
			yield* owner.syncFx(project);
			const state = yield* SubscriptionRef.get(owner.state);
			if (state.type !== "ready") throw new Error("Board unavailable");
			const unregisterFn = owner.registerSceneCaptureFn(
				state.resource.game,
				Deferred.succeed(captureEntered, undefined).pipe(Effect.andThen(Effect.never)),
			);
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
			yield* Deferred.await(captureEntered);
			expect(
				records
					.filter((record) => record.event === "board-command-step")
					.map(({ data }) => ({
						requestId: data?.requestId,
						commandId: data?.commandId,
						status: data?.status,
					})),
			).toEqual([
				{
					requestId: "native-request",
					commandId: "manual",
					status: "started",
				},
				{
					requestId: "native-request",
					commandId: "manual",
					status: "success",
				},
				{
					requestId: "native-request",
					commandId: "image",
					status: "started",
				},
			]);
			yield* Fiber.interrupt(fiber);
			expect(
				records.filter((record) => record.event === "board-command-step").at(-1)?.data,
			).toMatchObject({
				requestId: "native-request",
				commandId: "image",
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
