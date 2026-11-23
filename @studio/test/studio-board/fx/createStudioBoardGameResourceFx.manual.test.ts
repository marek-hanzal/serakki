import { describe, expect, it } from "@effect/vitest";
import { StudioBoardTestHostLayer } from "~test/studio-board/support/StudioBoardTestHostLayer";
import { Deferred, Effect, Exit, Fiber, SubscriptionRef } from "effect";
import { afterEach, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { studioBoardTestProject as project } from "~test/studio-board/support/studioBoardTestProject";

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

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
					Effect.provide(StudioBoardTestHostLayer),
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
					const successor = transport.workers.at(-1);
					if (successor === undefined) throw new Error("Missing successor Worker.");
					const open = successor.toWorker
						.flatMap((message) => {
							const parsed = GameWorkerProtocolSchema.safeParse(message);
							return parsed.success
								? [
										parsed.data,
									]
								: [];
						})
						.find(
							(message) =>
								message.kind === "request" && message.operation.op === "session.open",
						);
					if (open?.kind !== "request" || open.operation.op !== "session.open")
						throw new Error("Missing successor session.open.");
					expect(open.operation.payload.simulation.mode).toBe(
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
					Effect.provide(StudioBoardTestHostLayer),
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
					expect(state.resource.game.getStatusFn().playback.speedMultiplier).toBe(1);
					yield* owner.releaseCurrentFx;
					expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(false);
				} finally {
					yield* Deferred.succeed(releaseMode, undefined);
					yield* owner.shutdownFx;
				}
			}).pipe(Effect.scoped),
	);
});
