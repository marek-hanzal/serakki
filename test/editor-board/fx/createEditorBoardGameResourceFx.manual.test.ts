import { describe, expect, it } from "@effect/vitest";
import { Clock, Deferred, Effect, Exit, Fiber, Layer, SubscriptionRef } from "effect";
import { TestClock } from "effect/testing";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "./createEditorBoardGameResourceFx.release.test/failedCreationProject";

const HostLayer = Layer.mergeAll(
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(ProjectResourceUrls, {
		openSessionFx: Effect.succeed({
			readUrlFn: () => "test:board",
		}),
	}),
);

describe("Editor Board Manual settlement", () => {
	for (const mode of [
		"manual",
		"default",
		"speed_up",
		"batch-manual",
	] as const) {
		it.effect(`settles admitted ${mode} before a rebuild despite caller cancellation`, () =>
			Effect.gen(function* () {
				const rebaseEntered = yield* Deferred.make<void>();
				const releaseRebase = yield* Deferred.make<void>();
				let holdRebase = false;
				let clockReads = 0;
				const owner = yield* createEditorBoardGameResourceFx().pipe(
					Effect.provide(HostLayer),
					Effect.provideService(
						TickClockFx,
						Effect.gen(function* () {
							clockReads++;
							if (holdRebase) {
								holdRebase = false;
								yield* Deferred.succeed(rebaseEntered, undefined);
								yield* Deferred.await(releaseRebase);
							}
							return yield* Clock.currentTimeMillis;
						}),
					),
				);
				try {
					yield* owner.syncFx(project);
					if (mode === "default" || mode === "speed_up") yield* owner.setModeFx("manual");
					const before = yield* SubscriptionRef.get(owner.state);
					holdRebase = true;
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
							: owner.setModeFx(mode);
					const changing = yield* command.pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(rebaseEntered);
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
					yield* Deferred.succeed(releaseRebase, undefined);
					yield* Fiber.join(cancel);
					yield* Fiber.join(rebuild);
					const manual = mode === "manual" || mode === "batch-manual";
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(manual);
					const after = yield* SubscriptionRef.get(owner.state);
					if (before.type !== "ready" || after.type !== "ready")
						throw new Error("Expected ready Board.");
					expect(after.resource.game).not.toBe(before.resource.game);
					expect(after.resource.game.projectRevision).toBe(2);
					const readsAfterRebuild = clockReads;
					yield* TestClock.adjust(1000);
					if (manual) expect(clockReads).toBe(readsAfterRebuild);
					else expect(clockReads).toBeGreaterThan(readsAfterRebuild);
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
					yield* Deferred.succeed(releaseRebase, undefined);
					yield* owner.shutdownFx;
				}
			}),
		);
	}

	it.effect(
		"cancels an unadmitted mode without changing the settling mode or retained Game",
		() =>
			Effect.gen(function* () {
				const rebaseEntered = yield* Deferred.make<void>();
				const releaseRebase = yield* Deferred.make<void>();
				let holdRebase = false;
				const owner = yield* createEditorBoardGameResourceFx().pipe(
					Effect.provide(HostLayer),
					Effect.provideService(
						TickClockFx,
						Effect.gen(function* () {
							if (holdRebase) {
								holdRebase = false;
								yield* Deferred.succeed(rebaseEntered, undefined);
								yield* Deferred.await(releaseRebase);
							}
							return yield* Clock.currentTimeMillis;
						}),
					),
				);
				try {
					yield* owner.syncFx(project);
					holdRebase = true;
					const changing = yield* owner.setModeFx("manual").pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(rebaseEntered);
					const waiting = yield* owner.setModeFx("speed_up").pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Fiber.interrupt(waiting);
					expect(Exit.isFailure(yield* Fiber.await(waiting))).toBe(true);
					yield* Deferred.succeed(releaseRebase, undefined);
					yield* Fiber.join(changing);
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
					const state = yield* SubscriptionRef.get(owner.state);
					if (state.type !== "ready") throw new Error("Expected ready Board.");
					expect(state.resource.game.getSnapshotFn().cheats.speedUpGameplay).toBe(false);
					yield* owner.releaseCurrentFx;
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(false);
				} finally {
					yield* Deferred.succeed(releaseRebase, undefined);
					yield* owner.shutdownFx;
				}
			}),
	);
});
