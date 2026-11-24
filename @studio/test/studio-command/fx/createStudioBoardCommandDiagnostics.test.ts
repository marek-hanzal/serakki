import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Deferred, Effect, Fiber, SubscriptionRef } from "effect";
import { expect, it } from "@effect/vitest";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

import { afterEach, vi } from "vitest";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";

afterEach(() => vi.unstubAllGlobals());

it.effect(
	"records the interrupted native step without a false completion",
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
						}),
				}),
			);
			const project: ProjectPayloadSchema.Type = {
				projectId: "diagnostic-board",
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
			yield* Fiber.interrupt(fiber);
			const steps = records.filter((record) => record.event === "board-command-step");
			expect(steps).toHaveLength(1);
			expect(steps[0]).toMatchObject({
				sessionId: state.resource.game.diagnosticSessionId,
				data: {
					requestId: "native-request",
					commandId: "image",
					status: "interrupted",
				},
			});
			expect(records.some((record) => record.event === "board-command-batch-completed")).toBe(
				false,
			);
			expect(records.some((record) => record.data?.commandId === "must-not-run")).toBe(false);
			unregisterFn();
			yield* owner.shutdownFx;
		}),
);
