import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Layer, SubscriptionRef } from "effect";
import { afterEach, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const HostLayer = Layer.mergeAll(
	Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(ProjectResourceUrls, {
		openSessionFx: () =>
			Effect.succeed({
				readUrlFn: () => "test:board",
			}),
	}),
);

describe("Studio Board Manual settlement", () => {
	for (const mode of [
		"manual",
		"default",
		"batch-manual",
	] as const) {
		it.effect(`settles admitted ${mode} before a rebuild despite caller cancellation`, () =>
			Effect.gen(function* () {
				const transport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", transport.Worker);
				const modeEntered = yield* Deferred.make<void>();
				const releaseMode = yield* Deferred.make<void>();
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provide(HostLayer),
				);
				try {
					yield* owner.syncFx(project);
					const before = yield* SubscriptionRef.get(owner.state);
					if (before.type !== "ready") throw new Error("Expected ready Board.");
					if (mode === "default") yield* owner.setModeFx("manual", before.resource.game);
					yield* Effect.promise(() =>
						before.resource.game.requestFn({
							op: "session.activate",
							payload: {},
						}),
					);
					const setModeFn = before.resource.game.setSimulationModeFn;
					vi.spyOn(before.resource.game, "setSimulationModeFn").mockImplementation(
						(nextMode) =>
							Effect.runPromise(
								Deferred.succeed(modeEntered, undefined).pipe(
									Effect.andThen(Deferred.await(releaseMode)),
								),
							).then(() => setModeFn(nextMode)),
					);

					const command =
						mode === "batch-manual"
							? owner.runCommandsFx(project, [
									{
										id: "manual",
										type: "mode",
										data: {
											mode: "manual",
										},
									},
								])
							: owner.setModeFx(mode, before.resource.game);
					const changing = yield* command.pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(modeEntered);
					const cancel = yield* Fiber.interrupt(changing).pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					const rebuild = yield* owner
						.publishFx({
							...project,
							revision: 2,
						})
						.pipe(
							Effect.forkChild({
								startImmediately: true,
							}),
						);
					yield* Effect.yieldNow;
					expect(yield* SubscriptionRef.get(owner.state)).toBe(before);
					yield* Deferred.succeed(releaseMode, undefined);
					yield* Fiber.join(cancel);
					yield* Fiber.join(rebuild);
					const manual = mode === "manual" || mode === "batch-manual";
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(manual);
					const after = yield* SubscriptionRef.get(owner.state);
					if (before.type !== "ready" || after.type !== "ready")
						throw new Error("Expected ready Board.");
					expect(after.resource.game).not.toBe(before.resource.game);
					expect(after.resource.game.projectRevision).toBe(2);
					expect(after.resource.game.getStatusFn().playback.mode).toBe(
						manual ? "manual" : "automatic",
					);
					const result = yield* owner.runCommandsFx(
						{
							...project,
							revision: 2,
						},
						[
							{
								id: "runtime",
								type: "runtime",
							},
						],
					);
					expect(result.text).toContain(
						`Board mode at start: ${manual ? "manual" : "default"}`,
					);
				} finally {
					yield* Deferred.succeed(releaseMode, undefined);
					yield* owner.shutdownFx;
				}
			}).pipe(Effect.scoped),
		);
	}

	it.effect(
		"cancels an unadmitted mode without changing the settling mode or retained Game",
		() =>
			Effect.gen(function* () {
				const transport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", transport.Worker);
				const modeEntered = yield* Deferred.make<void>();
				const releaseMode = yield* Deferred.make<void>();
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provide(HostLayer),
				);
				try {
					yield* owner.syncFx(project);
					const before = yield* SubscriptionRef.get(owner.state);
					if (before.type !== "ready") throw new Error("Expected ready Board.");
					yield* Effect.promise(() =>
						before.resource.game.requestFn({
							op: "session.activate",
							payload: {},
						}),
					);
					const setModeFn = before.resource.game.setSimulationModeFn;
					vi.spyOn(before.resource.game, "setSimulationModeFn").mockImplementation(
						(nextMode) =>
							Effect.runPromise(
								Deferred.succeed(modeEntered, undefined).pipe(
									Effect.andThen(Deferred.await(releaseMode)),
								),
							).then(() => setModeFn(nextMode)),
					);

					const changing = yield* owner.setModeFx("manual", before.resource.game).pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(modeEntered);
					const waiting = yield* owner.setModeFx("speed_up", before.resource.game).pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Fiber.interrupt(waiting);
					expect(Exit.isFailure(yield* Fiber.await(waiting))).toBe(true);
					yield* Deferred.succeed(releaseMode, undefined);
					yield* Fiber.join(changing);
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
					const state = yield* SubscriptionRef.get(owner.state);
					if (state.type !== "ready") throw new Error("Expected ready Board.");
					expect(state.resource.game.getStatusFn().cheats.speedUpGameplay).toBe(false);
					yield* owner.releaseCurrentFx;
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(false);
				} finally {
					yield* Deferred.succeed(releaseMode, undefined);
					yield* owner.shutdownFx;
				}
			}).pipe(Effect.scoped),
	);
});
