import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { afterEach, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
afterEach(() => vi.unstubAllGlobals());
import { expect, it } from "@effect/vitest";
import { Effect, SubscriptionRef } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";

it.effect(
	"rejects a UI mode and Tick retained for a replaced Board even when project revision is unchanged",
	() =>
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: () => Effect.void,
				}),
				Effect.provideService(ProjectResourceUrls, {
					openSessionFx: () =>
						Effect.succeed({
							readUrlFn: () => "test:board",
						}),
				}),
			);
			try {
				const start = structuredClone(project.config.start);
				const launch = {
					launch: "first-take",
					space: U.second,
					paused: true,
				};
				yield* owner.syncFx(project, launch);
				const first = yield* SubscriptionRef.get(owner.state);
				if (first.type !== "ready") throw Error("Missing first Board.");
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
				expect(first.resource.game.getStatusFn().currentSpaceUid).toBe(U.second);
				expect(first.resource.game.config.start.initialSpaceUids).toContain(U.initial);
				expect(first.resource.game.config.start.initialSpaceUids).toContain(U.second);
				expect(project.config.start).toEqual(start);
				yield* owner.syncFx(project, launch);
				expect(yield* SubscriptionRef.get(owner.state)).toBe(first);
				const rejected = yield* owner
					.syncFx(project, {
						launch: "bad-take",
						space: 999991,
						paused: false,
					})
					.pipe(Effect.exit);
				expect(rejected._tag).toBe("Failure");
				expect(yield* SubscriptionRef.get(owner.state)).toBe(first);
				yield* owner.syncFx(project, {
					...launch,
					launch: "second-take",
				});
				const next = yield* SubscriptionRef.get(owner.state);
				if (next.type !== "ready") throw Error("Missing replacement Board.");
				expect(next.resource.game).not.toBe(first.resource.game);
				yield* owner.setModeFx("default", first.resource.game);
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
				const snapshot = next.resource.game.getViewFn();
				const result = yield* owner
					.runCommandsFx(
						project,
						[
							{
								id: "late-tick",
								type: "tick",
								data: {
									elapsedMs: 100,
								},
							},
						],
						undefined,
						first.resource.game,
					)
					.pipe(Effect.exit);
				expect(result._tag).toBe("Failure");
				expect(next.resource.game.getViewFn()).toBe(snapshot);
				yield* owner.setModeFx("manual", next.resource.game);
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
			} finally {
				yield* owner.shutdownFx;
			}
		}).pipe(Effect.scoped),
);
