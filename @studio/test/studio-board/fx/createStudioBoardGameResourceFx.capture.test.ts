import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, SubscriptionRef } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { StudioBoardTestHostLayer } from "~test/studio-board/support/StudioBoardTestHostLayer";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import {
	createProject,
	installWorkerTransportFn,
} from "./createStudioBoardGameResourceFx.test/fixture";

installWorkerTransportFn();

describe("Board screenshot capture", () => {
	it("waits for the newly rendered Board scene before capturing after reset", async () => {
		const owner = await Effect.runPromise(
			createStudioBoardGameResourceFx().pipe(Effect.provide(StudioBoardTestHostLayer)),
		);
		const project = createProject(1);
		await Effect.runPromise(owner.syncFx(project));
		const first = await Effect.runPromise(SubscriptionRef.get(owner.state));
		if (first.type !== "ready") throw new Error("Board is missing.");
		let oldCaptureCount = 0;
		const unregisterOldFn = owner.registerSceneCaptureFn(
			first.resource.game,
			Effect.sync(() => {
				oldCaptureCount++;
				return "data:image/png;base64,old";
			}),
		);
		const batch = Effect.runPromise(
			owner.runCommandsFx(project, [
				{
					id: "reset-before-capture",
					type: "reset",
				},
				{
					id: "new-image",
					type: "screenshot",
				},
			]),
		);
		let refreshedGame: StudioBoardGame | undefined;
		await vi.waitFor(async () => {
			const state = await Effect.runPromise(SubscriptionRef.get(owner.state));
			expect(state.type).toBe("ready");
			if (state.type !== "ready") return;
			expect(state.resource.game).not.toBe(first.resource.game);
			refreshedGame = state.resource.game;
		});
		if (refreshedGame === undefined) throw new Error("Reset Board is missing.");
		const unregisterNewFn = owner.registerSceneCaptureFn(
			refreshedGame,
			Effect.succeed("data:image/png;base64,new"),
		);
		const result = await batch;
		expect(result.screenshots).toEqual([
			{
				id: "new-image",
				dataUrl: "data:image/png;base64,new",
			},
		]);
		expect(oldCaptureCount).toBe(0);
		unregisterNewFn();
		unregisterOldFn();
		await Effect.runPromise(owner.releaseCurrentFx);
	});

	it.effect("keeps a late-registered Board capture alive beyond the registration deadline", () =>
		Effect.gen(function* () {
			const screenshotStarted = yield* Deferred.make<void>();
			const captureEntered = yield* Deferred.make<void>();
			const releaseCapture = yield* Deferred.make<void>();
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
					writeDiagnosticRecordFx: () => Effect.void,
				}),
			);
			const project = createProject(1);
			yield* owner.syncFx(project);
			const state = yield* SubscriptionRef.get(owner.state);
			if (state.type !== "ready") throw new Error("Board is missing.");
			// The batch activates its session immediately before the screenshot step starts.
			const requestFn = state.resource.game.requestFn;
			vi.spyOn(state.resource.game, "requestFn").mockImplementation((request) =>
				requestFn(request).then((response) => {
					if (request.op === "session.activate")
						Effect.runSync(Deferred.succeed(screenshotStarted, undefined));
					return response;
				}),
			);
			const batch = yield* Effect.forkChild(
				owner.runCommandsFx(project, [
					{
						id: "late-image",
						type: "screenshot",
					},
				]),
			);
			let unregisterFn: (() => void) | undefined;
			try {
				yield* Deferred.await(screenshotStarted);
				yield* Effect.yieldNow;
				yield* TestClock.adjust(1_000);
				expect(batch.pollUnsafe()).toBeUndefined();
				unregisterFn = owner.registerSceneCaptureFn(
					state.resource.game,
					Deferred.succeed(captureEntered, undefined).pipe(
						Effect.andThen(Deferred.await(releaseCapture)),
						Effect.as("data:image/png;base64,late"),
					),
				);
				yield* Deferred.await(captureEntered);
				yield* TestClock.adjust(4_000);
				expect(batch.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(releaseCapture, undefined);
				const result = yield* Fiber.join(batch);
				expect(result.status).toBe("success");
				expect(result.screenshots).toEqual([
					{
						id: "late-image",
						dataUrl: "data:image/png;base64,late",
					},
				]);
			} finally {
				unregisterFn?.();
				yield* Fiber.interrupt(batch);
				yield* owner.releaseCurrentFx;
			}
		}),
	);

	it.effect(
		"fails and retires an unsettled screenshot at its deadline, skipping the later Board command",
		() =>
			Effect.gen(function* () {
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provide(StudioBoardTestHostLayer),
				);
				const project = createProject(1);
				yield* owner.syncFx(project);
				const state = yield* SubscriptionRef.get(owner.state);
				if (state.type !== "ready") throw new Error("Board is missing.");
				const entered = yield* Deferred.make<void>();
				let cancelled = false;
				const unregisterFn = owner.registerSceneCaptureFn(
					state.resource.game,
					Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Effect.never),
						Effect.ensuring(
							Effect.sync(() => {
								cancelled = true;
							}),
						),
					),
				);
				const batch = yield* Effect.forkChild(
					owner.runCommandsFx(project, [
						{
							id: "unsettled-image",
							type: "screenshot",
						},
						{
							id: "later-board",
							type: "board",
							data: {},
						},
					]),
				);
				yield* Deferred.await(entered);
				yield* TestClock.adjust(14999);
				expect(batch.pollUnsafe()).toBeUndefined();
				yield* TestClock.adjust(1);
				const result = yield* Fiber.join(batch);
				expect(result.status).toBe("failed");
				expect(result.steps).toMatchObject([
					{
						id: "unsettled-image",
						status: "failed",
						error: expect.stringContaining(
							"The Board screenshot did not finish rendering.",
						),
					},
					{
						id: "later-board",
						status: "skipped",
					},
				]);
				expect(result.screenshots).toEqual([]);
				expect(cancelled).toBe(true);
				unregisterFn();
				yield* owner.releaseCurrentFx;
			}),
	);
});
